"use strict";

/**
 * Boosting (window): a server in Discord. #requests with everybody who wants a higher rank, one conversation for each
 * account the user plays on, #reviews and #rules. In the browser it is a part of Discord (browser/boostcord.js), without
 * the browser a page of its own. RLC.boosting: what ranked's pages show while somebody else's account is signed in.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const kit = ctx.ui.kit;
  const cash = (n) => ctx.ui.money(Math.round(n || 0), { full: true });
  const snap = () => ctx.snapshot() || null;
  const R = () => (typeof RLC !== "undefined" ? RLC.ranked : null);
  const emblem = (tier, size) => (R() && typeof R().emblem === "function" ? R().emblem(tier, size) : ctx.icon("medal", size));
  /** @type {any} */ let last = null; // the newest view, for the pages of ranked
  let at = "requests";
  /** @type {any} */ let page = null; // the page while it is open: { root, draw }

  const TINT = ["#5865f2", "#eb459e", "#3ba55c", "#faa61a", "#ed4245", "#00a8fc"];
  const face = (who, cls) => {
    const n = [...String(who)].reduce((a, c) => a + c.charCodeAt(0), 0);
    return h("span", { class: "bo-face " + (cls || ""), style: { background: TINT[n % TINT.length] } }, String(who || "?").slice(0, 1).toUpperCase());
  };
  /** the page is in sight again after matches were played: the numbers on it are old */
  let drawn = "";
  const watch = setInterval(async () => {
    if (!page || !page.root.isConnected || !page.root.getClientRects().length) return;
    if (JSON.stringify(await load()) !== drawn) void page.draw();
  }, 1500);
  const load = async () => (last = await ctx.invoke("view").catch(() => null));
  /** to the page where the match is searched */
  const toRanked = () => {
    if (RLC.browser && typeof RLC.browser.close === "function") RLC.browser.close();
    if (R() && typeof R().refresh === "function") R().refresh();
    RLC.shell.open("ranked.play");
  };

  /** @param {string} action @param {any} q @param {(r: any) => void} [then] before the page is drawn anew */
  async function call(action, q, then) {
    const r = await ctx.invoke(action, q).catch((e) => ({ ok: false, error: e.message }));
    if (!r || !r.ok) ctx.ui.toast((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")), "error");
    else if (r.text) ctx.ui.toast(r.text, r.tone === "bad" ? "error" : r.tone === "good" ? "success" : "info");
    if (r && r.ok && then) then(r);
    // the page first: the hub's own redraw takes a moment
    if (page && page.root.isConnected) await page.draw();
    else await load();
    if (RLC.ingame && typeof RLC.ingame.rankedAgain === "function") RLC.ingame.rankedAgain();
    void ctx.game.refresh();
    return r;
  }

  ctx.ui.addTab({
    id: "boosting.main", section: "career", title: "Boosting", order: 47,
    visible: () => !!(ctx.game.snapshot() || {}).career && !!snap(),
    badge: () => (snap() || {}).n || 0,
    ingame: { group: "social", sub: L("Fremde Konten hochspielen, gegen Geld", "Play other people's accounts up, for money"), icon: "medal" },
    render(el) {
      const root = h("div", { class: "bo" });
      el.append(h("style", null, CSS), root);
      let busy = false;
      const run = (action, q, then) => async () => {
        if (busy) return;
        busy = true;
        try {
          await call(action, q, then);
        } finally {
          busy = false;
        }
      };
      const btn = (key, title, action, q, kind, then) => kit.button(title, { small: true, key: "bo/" + key, kind, onClick: run(action, q, then) });
      const way = (x, size) => h("div", { class: "bo-way" }, h("div", null, emblem(x.from, size), h("small", null, x.fromName)), h("i", null, "→"), h("div", null, emblem(x.to, size), h("small", null, x.toName)));
      const sure = (x) => (x.vouches ? t(x.vouches === 1 ? L("1 Bewertung", "1 vouch") : L("{n} Bewertungen", "{n} vouches"), { n: x.vouches }) : t(L("Keine Bewertungen · Konto {n} Tage alt", "No vouches · account {n} days old"), { n: x.age }));

      function requests(v) {
        if (!v.able) return [h("p", { class: "bo-none" }, t(L("Hier fragt dich noch niemand: Spiel zuerst deine Platzierungsspiele in Ranked, mindestens bis Platin.", "Nobody asks you here yet: play your placement matches in ranked first, up to Platinum at least.")))];
        if (v.block) return [h("p", { class: "bo-none bad" }, v.block)];
        if (!v.offers.length) return [h("p", { class: "bo-none" }, t(v.off ? L("Anfragen sind in den Einstellungen ausgeschaltet.", "Requests are switched off in the settings.") : L("Gerade fragt niemand. Morgen sieht das vielleicht anders aus.", "Nobody is asking right now. That may be different tomorrow.")))];
        const full = v.jobs.length >= v.level.jobs;
        return v.offers.map((o) =>
          h("div", { class: "bo-msg" }, face(o.name), h("div", { class: "bo-body" },
            h("b", null, o.name, o.hurry ? h("em", { class: "hot" }, t(L("Eilig", "Urgent"))) : null, h("small", { class: o.vouches ? "" : "bad" }, sure(o))),
            h("p", null, o.ask), h("p", null, o.why),
            h("div", { class: "bo-card" }, way(o, 58), h("div", { class: "bo-facts" }, h("strong", null, cash(o.pay)), h("span", null, `${o.mode}v${o.mode} · ${o.region.toUpperCase()}`), h("span", null, t(o.days === 1 ? L("1 Tag Zeit", "1 day") : L("{n} Tage Zeit", "{n} days"), { n: o.days })))),
            h("div", { class: "bo-acts" },
              btn("yes" + o.id, L("Annehmen", "Accept"), "answer", { id: o.id, how: "yes" }, full ? "" : "primary", (r) => (at = "job" + r.job)),
              btn("half" + o.id, L("Hälfte vorab (−10 %)", "Half up front (−10%)"), "answer", { id: o.id, how: "half" }, "", (r) => (at = "job" + r.job)),
              o.asked ? null : btn("more" + o.id, L("Mehr verlangen", "Ask for more"), "answer", { id: o.id, how: "more" }),
              btn("no" + o.id, L("Ablehnen", "Decline"), "answer", { id: o.id, how: "no" }, "ghost")))));
      }
      const HEAT = [[70, L("Fällt stark auf", "Stands out a lot"), "bad"], [36, L("Fällt auf", "Stands out"), "warm"], [0, L("Unauffällig", "Inconspicuous"), "good"]];
      const heatOf = (n) => HEAT.find((x) => n >= x[0]);
      function job(v, j) {
        const heat = heatOf(j.heat);
        return [
          h("div", { class: "bo-job" + (j.on ? " on" : "") },
            h("div", { class: "bo-top" }, way(j, 74),
              h("div", { class: "bo-num" }, h("b", null, j.mmr.toLocaleString("en-US")), h("small", null, "MMR")), h("div", { class: "bo-num" }, h("b", null, j.left.toLocaleString("en-US")), h("small", null, t(L("fehlen noch", "to go")))),
              h("div", { class: "bo-num" }, h("b", null, `${j.w} – ${j.l}`), h("small", null, t(L("Siege – Niederlagen", "wins – losses")))), h("div", { class: "bo-num" }, h("b", { class: j.days <= 1 ? "bad" : "" }, j.days), h("small", null, t(j.days === 1 ? L("Tag übrig", "day left") : L("Tage übrig", "days left"))))),
            h("div", { class: "bo-bar" }, h("i", { style: { width: Math.round(j.share * 100) + "%" } })),
            h("div", { class: "bo-heat " + heat[2] }, h("span", null, t(heat[1])), h("div", { class: "bo-bar" }, h("i", { style: { width: Math.max(2, j.heat) + "%" } })), h("small", null, t(L("Siege in Folge und hohe Ergebnisse fallen auf. Ein Tag Pause beruhigt.", "Win streaks and big scores stand out. A day of rest calms it down.")))),
            h("div", { class: "bo-acts" },
              j.on
                ? [kit.button(L("Ranked spielen", "Play ranked"), { key: "bo/play", kind: "primary", onClick: toRanked }), btn("out", L("Zurück auf mein Konto", "Back to my account"), "logout", {})]
                : kit.button(L("Auf dieses Konto wechseln", "Switch to this account"), { key: "bo/in", kind: "primary", onClick: run("login", { id: j.id }) }),
              j.hidden ? h("span", { class: "bo-tag" }, t(L("VPN an", "VPN on"))) : btn("hide", t(L("VPN einschalten ({m})", "Switch a VPN on ({m})"), { m: cash(v.hide) }), "hide", { id: j.id }),
              kit.button(L("Konto zurückgeben", "Give the account back"), { small: true, key: "bo/quit", kind: "ghost", onClick: async () => {
                const yes = await ctx.ui.choice({ title: t(L("Konto von {n} zurückgeben?", "Give {n}'s account back?"), { n: j.name }), text: j.got ? t(L("Du bekommst nichts und zahlst {m} zurück. Dein Ruf leidet.", "You get nothing and pay {m} back. Your name suffers."), { m: cash(j.got) }) : L("Du bekommst nichts, und dein Ruf leidet.", "You get nothing, and your name suffers."), options: [{ label: L("Zurückgeben", "Give it back"), value: "yes" }, { label: L("Weiterspielen", "Keep playing"), value: "" }] });
                if (yes === "yes") await run("quit", { id: j.id }, () => (at = "requests"))();
              } }))),
          ...j.chat.map((c) => (c.who === "bot" ? h("p", { class: "bo-sys " + c.tone }, c.text) : h("div", { class: "bo-msg " + c.who }, face(c.who === "me" ? "Ich" : j.name, c.who), h("div", { class: "bo-body" }, h("b", null, c.who === "me" ? t(L("Du", "You")) : j.name), h("p", { class: c.tone }, c.text))))),
          j.ask ? h("div", { class: "bo-acts in" }, btn("ay", j.ask.yes, "reply", { id: j.id, yes: true }, "primary"), btn("an", j.ask.no, "reply", { id: j.id, yes: false })) : null,
        ];
      }
      const HOW = { done: L("Bezahlt: {m}", "Paid: {m}"), cheated: L("Nicht bezahlt", "Did not pay"), caught: L("Aufgeflogen", "Came out"), late: L("Zu spät", "Too late"), quit: L("Abgebrochen", "Given up") };
      const reviews = (v) => (v.done.length
        ? v.done.map((x) => h("div", { class: "bo-msg" }, face(x.name), h("div", { class: "bo-body" }, h("b", null, x.name, h("small", null, `${x.fromName} → ${x.toName} · ${x.w} – ${x.l}`)), x.stars ? h("p", { class: "bo-stars" }, "★".repeat(x.stars), h("span", null, "★".repeat(5 - x.stars))) : null, h("p", null, x.words), h("p", { class: x.how === "done" ? "good" : "bad" }, t(HOW[x.how], { m: cash(x.got) })))))
        : [h("p", { class: "bo-none" }, t(L("Noch keine Bewertungen. Die erste kommt mit deinem ersten Auftrag.", "No reviews yet. The first one comes with your first job.")))]);
      /** a stranger who wants the user's own account */
      function buyer(x) {
        const sell = async () => {
          const yes = await ctx.ui.choice({
            title: t(L("Dein Konto an {n} verkaufen?", "Sell your account to {n}?"), { n: x.name }),
            text: t(L("Du bekommst {m}, wenn {n} bezahlt. Dein Rang ist dann in allen Modi weg, und du spielst neue Platzierungsspiele. Fliegt es auf, bist du für Ranked gesperrt.", "You get {m} if {n} pays. Your rank is gone in every mode then, and you play placement matches again. If it comes out, you are banned from ranked."), { m: cash(x.pay), n: x.name }),
            options: [{ label: L("Verkaufen", "Sell"), value: "yes", kind: "danger" }, { label: L("Abbrechen", "Cancel"), value: "no" }],
          });
          if (yes === "yes") await run("buyer", { id: x.id, how: "sell" })();
        };
        return [
          h("div", { class: "bo-card" }, h("div", { class: "bo-way" }, h("div", null, emblem(x.tier, 58), h("small", null, x.rank))), h("div", { class: "bo-facts" }, h("strong", null, cash(x.pay)), h("span", null, t(L("für dein Ranked-Konto", "for your ranked account"))), h("span", { class: x.vouches ? "" : "bad" }, sure(x)))),
          ...x.chat.map((c) => (c.who === "bot" ? h("p", { class: "bo-sys " + c.tone }, c.text) : h("div", { class: "bo-msg " + c.who }, face(c.who === "me" ? t(L("Ich", "Me")) : x.name, c.who), h("div", { class: "bo-body" }, h("b", null, c.who === "me" ? t(L("Du", "You")) : x.name), h("p", null, c.text))))),
          x.over || x.wait ? null : h("div", { class: "bo-acts in" },
            kit.button(L("Verkaufen", "Sell"), { small: true, key: "bo/sell" + x.id, kind: "primary", onClick: sell }),
            x.asked ? null : btn("bmore" + x.id, L("Mehr verlangen", "Ask for more"), "buyer", { id: x.id, how: "more" }),
            btn("bno" + x.id, L("Ablehnen", "Decline"), "buyer", { id: x.id, how: "no" }, "ghost")),
        ].filter(Boolean);
      }
      const RULES = [
        [L("Annehmen", "Accept"), L("Jemand schreibt dir Rang, Preis und Frist. Der Rang ist nie höher als dein eigener.", "Somebody writes you the rank, the price and the deadline. The rank is never above your own.")],
        [L("Konto wechseln", "Switch the account"), L("In Ranked spielst du dann auf dem fremden Konto. Deine eigene MMR bewegt sich nicht.", "In ranked you play on their account then. Your own MMR does not move.")],
        [L("Nicht auffallen", "Do not stand out"), L("Viele Siege am gleichen Tag, lange Serien und hohe Ergebnisse fallen auf. Ein VPN hilft, eine Pause auch.", "Many wins on one day, long streaks and big scores stand out. A VPN helps, and so does a break.")],
        [L("Wenn es auffliegt", "When it comes out"), L("Das Konto ist weg, das Geld auch, und du bist für Ranked gesperrt: 7 Tage, dann 14, dann 30. Dein Team und deine Fans erfahren davon.", "The account is gone and so is the money, and you are banned from ranked: 7 days, then 14, then 30. Your team and your fans hear of it.")],
        [L("Wer zahlt nicht?", "Who does not pay?"), L("Konten ohne Bewertungen sind ein Risiko. Verlang die Hälfte vorab.", "Accounts without vouches are a risk. Ask for half up front.")],
      ];
      const rules = () => [...RULES.map(([a, b]) => h("div", { class: "bo-rule" }, h("b", null, t(a)), h("p", null, t(b)))), h("p", { class: "bo-none" }, t(L("Nur in deiner Karriere, mit Karriere-Geld. Im echten Rocket League ist Boosting verboten.", "Only in your career, with career money. In the real Rocket League boosting is forbidden.")))];

      async function draw() {
        const v = await load();
        if (!root.isConnected) return;
        drawn = JSON.stringify(v);
        if (!v) return void root.replaceChildren(kit.empty({ size: "inline", text: L("Boosting gibt es nur in einer Spielerkarriere mit Ranked.", "Boosting is only in a player career with ranked.") }));
        const j = v.jobs.find((x) => "job" + x.id === at);
        if (at.startsWith("job") && !j) at = v.done.length ? "reviews" : "requests";
        const b = (v.buyers || []).find((x) => "buy" + x.id === at);
        if (at.startsWith("buy") && !b) at = "requests";
        const ch = (id, name, n) => h("button", { class: "bo-ch" + (at === id ? " on" : ""), "data-focus-key": "bo/ch/" + id, onclick: () => ((at = id), draw()) }, name, n ? h("em", null, n) : null);
        const head = b ? [face(b.name, "small"), h("b", null, b.name), h("span", null, t(L("will dein Konto kaufen", "wants to buy your account")))] : j ? [face(j.name, "small"), h("b", null, j.name), h("span", null, `${j.mode}v${j.mode} · ${j.region.toUpperCase()} · ${cash(j.pay)}${j.got ? ` (${t(L("{m} schon bekommen", "{m} received"), { m: cash(j.got) })})` : ""}`)] : [h("b", null, "# " + ({ requests: "requests", reviews: "reviews", rules: "rules" })[at])];
        const put = () =>
          root.replaceChildren(h("div", { class: "bo-win" },
            h("nav", null, h("b", { class: "bo-title" }, "Boosting"), h("small", null, t(L("Kanäle", "Channels"))),
              ch("requests", "# requests", v.offers.length), ch("reviews", "# reviews"), ch("rules", "# rules"),
              (v.buyers || []).length ? h("small", null, t(L("Direktnachrichten", "Direct messages"))) : null,
              ...(v.buyers || []).map((x) => h("button", { class: "bo-ch who" + ("buy" + x.id === at ? " on" : ""), "data-focus-key": "bo/ch/buy" + x.id, onclick: () => ((at = "buy" + x.id), draw()) }, face(x.name, "small"), h("span", null, x.name, h("small", null, cash(x.pay))), x.over || x.wait ? null : h("em", null, "1"))),
              v.jobs.length ? h("small", null, t(L("Deine Aufträge", "Your jobs")), ` · ${v.jobs.length}/${v.level.jobs}`) : null,
              ...v.jobs.map((x) => h("button", { class: "bo-ch who" + ("job" + x.id === at ? " on" : ""), "data-focus-key": "bo/ch/job" + x.id, onclick: () => ((at = "job" + x.id), draw()) }, face(x.name, "small"), h("span", null, x.name, h("small", null, x.on ? t(L("Angemeldet", "Signed in")) : x.toName)), x.ask ? h("em", null, "1") : null))),
            h("main", null, h("header", null, head), h("div", { class: "bo-chat" }, ...(b ? buyer(b) : j ? job(v, j) : at === "reviews" ? reviews(v) : at === "rules" ? rules() : requests(v)))),
            h("aside", null,
              h("small", null, t(L("Dein Ruf", "Your name"))), h("b", { class: "bo-lvl" }, v.level.name),
              v.level.next ? [h("div", { class: "bo-bar" }, h("i", { style: { width: Math.round(v.level.next.share * 100) + "%" } })), h("p", { class: "bo-dim" }, t(L("Als Nächstes: {n}", "Next: {n}"), { n: v.level.next.name }))] : null,
              h("small", null, t(L("Verdient", "Earned"))), h("b", { class: "bo-lvl" }, cash(v.earned)),
              h("small", null, t(L("Aufträge", "Jobs"))), h("b", { class: "bo-lvl" }, v.done.filter((x) => x.how === "done").length),
              v.bans ? [h("small", null, t(L("Sperren", "Bans"))), h("b", { class: "bo-lvl bad" }, v.bans)] : null,
              v.on != null && !(j && j.on) ? h("div", { class: "bo-now" }, h("p", null, t(L("Du bist auf dem Konto von {n}.", "You are on {n}'s account."), { n: (v.jobs.find((x) => x.on) || {}).name || "?" })), btn("out2", L("Zurück auf mein Konto", "Back to my account"), "logout", {})) : null)));
        if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
        else put();
        const chat = root.querySelector(".bo-chat");
        if (chat && j) chat.scrollTop = 0;
      }
      page = { root, draw };
      draw();
    },
  });

  // somebody writes: a request, a question while the job runs, the end of a deadline
  ctx.on("news", (x) => {
    // (the page is open: it shows there)
    if (page && page.root.isConnected && page.root.getClientRects().length) return void page.draw();
    void load();
    const go = () => {
      at = x.kind === "buyer" ? "buy" + x.id : x.kind === "talk" ? "job" + x.id : x.kind === "end" ? "reviews" : "requests";
      RLC.shell.open("boosting.main");
    };
    ctx.ui.notify({ kicker: "Discord · Boosting", title: x.name, text: x.text, timeout: 9000, action: { label: t(L("Ansehen", "Open")), run: go } });
  });

  // ------------------------------------------------------------------ on ranked's pages

  /** ranked: which account it is, how far it is, and the way back; null on the own one @param {any} v ranked's view */
  let asked = "";
  const onAccount = (v) => {
    const b = v && v.boost;
    if (!b || !b.on) return null;
    const j = last && last.jobs.find((x) => x.id === b.id);
    // a match was played since: the job's numbers are older than ranked's
    const now = (v.modes && v.modes[b.mode] && v.modes[b.mode].mmr) || 0;
    if (asked !== `${b.id}:${now}` && (!j || j.mmr !== now)) {
      asked = `${b.id}:${now}`;
      void load().then(() => {
        if (page && page.root.isConnected) void page.draw();
        if (RLC.ingame && typeof RLC.ingame.rankedAgain === "function") RLC.ingame.rankedAgain();
      });
    }
    if (!j) return { name: b.name, mode: b.mode, job: null };
    return { name: b.name, mode: b.mode, job: j, short: t(L("Noch {n} MMR", "{n} MMR to go"), { n: j.left }), line: t(L("{a} → {b} · noch {n} MMR", "{a} → {b} · {n} MMR to go"), { a: j.fromName, b: j.toName, n: j.left }), heat: j.heat };
  };
  const RL = /** @type {any} */ (RLC);
  RL.boosting = {
    on: onAccount,
    load,
    pay: cash,
    heatName: (n) => t(n >= 70 ? L("Fällt stark auf", "Stands out a lot") : n >= 36 ? L("Fällt auf", "Stands out") : L("Unauffällig", "Inconspicuous")),
    back: () => call("logout", {}).then((r) => (R() && typeof R().refresh === "function" && R().refresh(), r)),
    open: () => (last && last.on != null && (at = "job" + last.on), RLC.shell.open("boosting.main")),
    /** the result screen's line about the job @param {any} job */
    result: (job) =>
      !job ? "" : job.end ? job.end.text : t(L("Konto von {n}: noch {m} MMR bis {to}", "{n}'s account: {m} MMR to {to}"), { n: job.name, m: job.left, to: job.toName }) + (job.heat >= 36 ? " · " + t(job.heat >= 70 ? L("Es fällt stark auf", "It stands out a lot") : L("Es fällt auf", "It stands out")) : ""),
  };
  if (snap() && snap().on != null) void load();

  const CSS = `
.bo { height: 100%; color: #dbdee1; font-size: 15.5px; } .bo p { margin: 0; line-height: 1.45; } .bo small { color: #949ba4; font-size: 13px; font-weight: 400; } .bo .good { color: #80d8a2 !important; } .bo .bad { color: #ff9a94 !important; }
.bo-win { display: grid; grid-template-columns: 230px minmax(0, 1fr) 210px; height: 100%; min-height: 520px; border-radius: 12px; overflow: hidden; background: #313338; } .bo-win > nav, .bo-win > aside { padding: 16px 14px; background: #2b2d31; overflow: auto; } .bo-win > nav > small, .bo-win > aside > small { display: block; margin: 16px 0 6px; } .bo-title { display: block; color: #fff; font-size: 18px; }
.bo-ch { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 38px; padding: 4px 10px; border: 0; border-radius: 6px; background: none; color: #949ba4; font: inherit; text-align: left; cursor: pointer; } .bo-ch:hover, .bo-ch.on { background: #404249; color: #fff; } .bo-ch em { margin-left: auto; min-width: 20px; padding: 0 6px; border-radius: 10px; background: #f23f43; color: #fff; font-size: 12.5px; font-style: normal; text-align: center; } .bo-ch.who span:not(.bo-face) { min-width: 0; overflow: hidden; text-overflow: ellipsis; } .bo-ch.who small { display: block; }
.bo-win > main { display: flex; flex-direction: column; min-width: 0; min-height: 0; } .bo-win header { display: flex; align-items: center; gap: 12px; padding: 13px 20px; border-bottom: 1px solid #26272b; } .bo-win header b { color: #fff; font-size: 17px; } .bo-win header > span:last-child:not(.bo-face) { color: #949ba4; } .bo-chat { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 18px; padding: 20px; overflow: auto; } .bo-chat > * { flex: none; }
.bo-face { flex: none; display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; color: #fff; font-weight: 700; line-height: 1; } .bo-face.small { width: 30px; height: 30px; font-size: 13px; } .bo-msg { display: flex; gap: 14px; } .bo-body { min-width: 0; flex: 1; } .bo-body > b { display: flex; align-items: baseline; gap: 10px; color: #fff; } .bo-body em { padding: 1px 7px; border-radius: 4px; background: #5865f2; color: #fff; font-style: normal; font-size: 12px; } .bo-body em.hot { background: #d8553c; }
.bo-card { display: flex; align-items: center; gap: 30px; width: fit-content; max-width: 100%; margin: 12px 0; padding: 14px 24px 14px 18px; border-radius: 12px; background: #2b2d31; border: 1px solid #3f4147; } .bo-way { display: flex; align-items: center; gap: 14px; } .bo-way > div { display: grid; justify-items: center; gap: 4px; min-width: 96px; text-align: center; } .bo-way > i { font-style: normal; font-size: 24px; color: #949ba4; } .bo-way small { color: #dbdee1; } .bo-facts { display: grid; gap: 2px; } .bo-facts strong { font-size: 27px; color: #fff; line-height: 1.15; }
.bo-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; } .bo-acts.in { margin-left: 56px; } .bo .rlc-btn { min-height: 38px !important; height: auto !important; padding: 8px 15px !important; font-size: 15px !important; } .bo-tag { padding: 6px 12px; border-radius: 6px; background: #24452f; color: #80d8a2; font-size: 14px; }
.bo-job { display: grid; gap: 14px; padding: 18px 20px; border-radius: 12px; background: #2b2d31; border: 1px solid #3f4147; } .bo-job.on { border-color: #5865f2; } .bo-top { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 34px; } .bo-num b { display: block; font-size: 26px; line-height: 1.15; color: #fff; } .bo-bar { height: 8px; border-radius: 4px; background: #1e1f22; overflow: hidden; } .bo-bar i { display: block; height: 100%; border-radius: 4px; background: #5865f2; }
.bo-heat { display: grid; grid-template-columns: 150px minmax(0, 1fr); align-items: center; gap: 4px 14px; } .bo .bo-heat { color: inherit !important; } .bo-heat small { grid-column: 2; } .bo-heat.good i { background: #3ba55c; } .bo-heat.warm i { background: #faa61a; } .bo-heat.bad i { background: #ed4245; } .bo-heat.warm > span { color: #ffc65c; } .bo-heat.bad > span { color: #ff9a94; } .bo-heat.good > span { color: #80d8a2; }
.bo-sys { align-self: center; padding: 5px 14px; border-radius: 14px; background: #2b2d31; color: #b5bac1; font-size: 14px; text-align: center; } .bo-none, .bo-dim { color: #949ba4; } .bo-stars { color: #ffc65c; letter-spacing: 2px; } .bo-stars span { color: #4e5058; } .bo-rule b { color: #fff; } .bo-lvl { display: block; margin-bottom: 8px; font-size: 20px; color: #fff; } .bo-now { display: grid; gap: 10px; margin-top: 20px; padding: 12px; border-radius: 10px; background: #383a40; }
`;
  return {
    deactivate() {
      clearInterval(watch);
      delete RL.boosting;
    },
  };
};
