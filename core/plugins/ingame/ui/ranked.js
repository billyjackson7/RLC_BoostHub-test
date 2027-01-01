"use strict";

/** Ranked: the playlists on the left, your season on the right, the search at the bottom. While a match is searched
 *  the page stays as it is and the button counts; the found match has a screen of its own (versus.js). */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t, safe } = ig;
  const R = () => RLC.ranked;
  const MODES = [1, 2, 3];
  const NAME = { 1: L("Solo-Duell", "Solo duel"), 2: L("Doppel", "Doubles"), 3: L("Standard", "Standard") };
  const nameOf = (m) => `${m}v${m} ${t(NAME[m])}`;
  /** big: "1v1 SOLO DUEL" */
  const bigName = (m) => `${m}v${m} ${t(NAME[m]).toUpperCase()}`;
  let mode = 0;
  /** @type {any} */ let view = null;
  let asked = 0;
  let loading = false;

  function load() {
    if (loading || !R()) return;
    loading = true;
    asked = Date.now();
    R().view().then((v) => (view = v), (e) => ctx.log.warn("ranked:", e)).finally(() => {
      loading = false;
      ig.sync();
    });
  }
  /** somebody else's account is signed in (plugin boosting): { name, mode, job, line, heat }, else null */
  const other = (v) => (typeof RLC !== "undefined" && RLC.boosting && v ? safe(() => RLC.boosting.on(v), null) : null);
  const modeOf = (v) => (v.boost && v.boost.on ? v.boost.mode : mode ? mode : (mode = v.party ? 2 : (v.log && v.log[0] && Number(v.log[0].mode)) || 2));
  const placed = (m) => !!(m && m.placement && m.placement.done);
  const n0 = (n) => (n == null || !Number.isFinite(Number(n)) ? "–" : Math.round(Number(n)).toLocaleString("en-US"));

  /** Road to Pro's ranked games for today are played */
  const capped = (v) => !!v.road && v.road.left <= 0 && !v.pending;
  /** why this playlist cannot be searched now ("" = it can) */
  function blocked(v, m) {
    // [MEGAPACK-HOOK: ranked-tournaments] Hard Ranked lock while registered for or playing in a Ranked Tournament
    const rtBlock = (typeof RLC !== "undefined" && RLC.careerEvents && RLC.careerEvents.blockReason()) || (typeof RLC !== "undefined" && RLC.rankedTournaments && typeof RLC.rankedTournaments.blockReason === "function" ? safe(() => RLC.rankedTournaments.blockReason(), "") : "");
    if (rtBlock) return rtBlock;
    if (v.boost && v.boost.on && m !== v.boost.mode) return R().errText("boostMode");
    if (capped(v)) return R().errText("roadCap", { n: v.road.of });
    const mates = v.party ? v.party.mates.filter((x) => x.coop) : [];
    if (v.party && m === 1) return R().errText("party1");
    if (v.party && m === 2 && v.party.size >= 3) return R().errText("party2");
    if (v.party && m === 3 && v.party.blocked3) return R().errText("partyRanks");
    const wait = mates.find((x) => !R().coopReady(x));
    if (wait) return t(L("Warte auf {name}", "Waiting for {name}"), { name: wait.name });
    const rl = (v.rl && v.rl[m]) || { ok: false, why: "game" };
    return rl.ok || mates.length ? "" : R().errText(rl.why);
  }

  function playlist(v, m, i, live, compact) {
    const x = v.modes[m] || {};
    const on = m === modeOf(v);
    const streak = x.streak > 1 ? h("span", { class: "g-up" }, ` (${t(L("{n} Siege in Folge", "{n} win streak"), { n: x.streak })})`) : x.streak < -1 ? h("span", { class: "g-down" }, ` (${t(L("{n} Niederlagen", "{n} losses"), { n: -x.streak })})`) : null;
    if (streak) streak.style.cssText = "display:inline";
    const left = x.placement ? x.placement.of - x.placement.played : v.placements || 10;
    return ig.card({
      key: "ranked/mode/" + m,
      i,
      on,
      first: on,
      art: R().emblem(placed(x) ? x.tier : -1, compact ? 74 : 104),
      title: bigName(m),
      plain: true,
      lines: placed(x)
        ? [R().rankLabel(x.tier, x.div), t(L("Bestwert: {p}", "Peak: {p}"), { p: R().peakShort(x.peak, x.peakRank) }), h("span", null, `MMR: ${n0(x.mmr)}`, x.regionPos ? ` · #${n0(x.regionPos)} ${String(x.region || "").toUpperCase()}` : null, streak)]
        : [t(L("Nicht platziert", "Unranked")), left === 1 ? t(L("Noch 1 Platzierungsspiel", "1 placement match left")) : t(L("Noch {n} Platzierungsspiele", "{n} placement matches left"), { n: left }), x.mmr != null ? `${x.w} – ${x.l}` : null],
      side: on ? [ig.tag(L("Gewählt", "Selected")), live || (!blocked(v, m) && !v.pending) ? h("small", null, t(live ? L("Suche läuft", "Matchmaking active") : L("Bereit zur Suche", "Ready to queue"))) : null] : t(L("Wählen", "Select")),
      run: () => {
        if (live) return;
        // the playlist that is chosen already: a second press searches (two presses to a match)
        if (on) return blocked(v, m) ? ctx.ui.toast(blocked(v, m), "info") : find(v);
        mode = m;
        ig.redraw();
      },
    });
  }

  function overview(v) {
    const m = modeOf(v);
    const x = v.modes[m] || {};
    const games = (x.w || 0) + (x.l || 0);
    const mine = (v.log || []).filter((r) => Number(r.mode) === m && r.line && r.line.goals != null);
    const sum = (k) => mine.reduce((a, r) => a + (Number(r.line[k]) || 0), 0);
    const ok = placed(x);
    const top = ok ? x.peakRank || { tier: x.tier, div: x.div } : null;
    const items = [
      { icon: "calendar", label: L("Matches", "Matches"), value: n0(games) },
      { icon: "trophy", label: L("Siege", "Wins"), value: games ? `${x.w} (${Math.round((100 * x.w) / games)}%)` : "0" },
      // both places always stand here, however many matches there are
      { icon: "medal", label: L("Region", "Region"), value: x.regionPos ? `#${n0(x.regionPos)} ${String(x.region || "").toUpperCase()}` : "–" },
      { icon: "globe", label: L("Weltweit", "Worldwide"), value: x.pos ? "#" + n0(x.pos) : "–" },
      { art: R().emblem(top ? top.tier : -1, 38), label: L("Bestwert", "Peak rank"), value: top ? R().rankShort(top.tier, top.div) : "–" },
    ];
    // where the rank starts and the next one (the ranks of the time in RLCS History)
    const lo = ok ? x.lo : 0;
    const hi = ok ? x.next : 0;
    const up = ok ? x.nextTier : -1;
    const s = v.ranked;
    const r = s && s.reward;
    return h(
      "div",
      { class: "g-panel g-glass mv", style: { "--i": 1 } },
      h("span", { class: "g-k g-kk" }, t(L("Deine Saison · {m}", "Season stats · {m}"), { m: nameOf(m) }), mine.length ? h("small", null, t(L("{g} Tore · {a} Vorlagen", "{g} goals · {a} assists"), { g: n0(sum("goals")), a: n0(sum("assists")) })) : null),
      ig.stats(items),
      ok
        ? h("div", { class: "g-prog" }, R().emblem(x.tier, 42), h("div", null, h("span", { class: "g-k" }, t(L("Fortschritt", "Rank progress"))), ig.track(hi ? (x.mmr - lo) / (hi - lo) : 1), h("span", { class: "g-ends" }, h("span", null, [`${n0(x.mmr)} MMR`, R().divLabel(x.div)].filter(Boolean).join(" · ")), hi ? h("span", null, `${R().rankLabel(up, 0, false)} · ${n0(hi)}`) : null)), hi ? R().emblem(up, 42) : h("i"))
        : h("div", { class: "g-prog" }, R().emblem(-1, 42), h("div", null, h("span", { class: "g-k" }, t(L("Platzierungsspiele", "Placement matches"))), ig.track(x.placement ? x.placement.played / x.placement.of : 0), h("span", { class: "g-ends" }, h("span", null, `${x.placement ? x.placement.played : 0} / ${x.placement ? x.placement.of : v.placements || 10}`), h("span", null, t(L("dann siehst du deinen Rang", "then your rank shows"))))), h("i")),
      r
        ? h(
            "div",
            { class: "g-inset" },
            h("b", null, t(L("Saison-Belohnungen", "Season rewards"))),
            h("span", null, r.next != null ? t(L("Nächste Stufe: {l}", "Next level: {l}"), { l: R().levelName(r.next) }) : t(L("Höchste Stufe erreicht", "Top level reached"))),
            ig.track(r.next != null ? r.wins / r.of : 1, true),
            h("span", null, r.next != null ? t(L("{a} von {b} Siegen", "{a} of {b} wins"), { a: r.wins, b: r.of }) : ""),
            h("span", { class: "g-thumb" }, R().emblem(r.next != null ? r.next : r.tier, 62))
          )
        : null,
      h(
        "div",
        { class: "g-btns" },
        ig.btn2("ranked/boards", "globe", L("Bestenliste", "Leaderboard"), () => ig.boardsOf(m)),
        ig.btn2("ranked/history", "calendar", L("Letzte Matches", "Match history"), () => ig.rankedLog()),
        s && s.rewards ? ig.btn2("ranked/rewards", "medal", L("Belohnungen", "Rewards"), () => ig.rankedRewards()) : null,
        ig.btn2("ranked/sim", "forward", t(L("Simulieren ({n})", "Simulate ({n})"), { n: v.simsLeft || 0 }), () => {
          const why = blocked(v, m);
          if (why) return ctx.ui.toast(why, "info");
          R().queue(m, null, "sim");
        })
      )
    );
  }

  function party(v) {
    const f = ig.facts() || {};
    const mates = (v.party && v.party.mates) || [];
    const who = (name, sub, pic, run) => h(run ? "button" : "div", { class: "g-who", "data-focus-key": run ? "ranked/party/" + name : null, onclick: run || null }, h("span", { class: "g-pic", style: pic ? { backgroundImage: `url("${pic}")` } : null }, pic ? null : ctx.icon("user", 24)), h("span", null, h("b", null, name), h("small", { class: "g-up" }, sub)));
    const add = (i) => h("button", { class: "g-who add", "data-focus-key": "ranked/invite/" + i, onclick: () => ig.partyPage(modeOf(v) === 3 || mates.length ? 3 : 2) }, "+ ", t(L("Einladen", "Invite friend")));
    const cells = [who(f.name || "", ig.titled(ig.worn()) || t(L("Bereit", "Ready")), f.avatar), ...mates.slice(0, 2).map((m) => who(m.name, !m.coop || R().coopReady(m) ? t(L("Bereit", "Ready")) : t(L("Wartet", "Waiting")), null, () => ig.partyPage()))];
    // somebody asks to play with you today
    const ask = cells.length < 3 && (v.invites || [])[0];
    if (ask)
      cells.push(
        h("button", { class: "g-who add", "data-focus-key": "ranked/asks/" + ask.pid, onclick: async () => {
          const a = await R().call("partyInvite", { pid: ask.pid, mode: ask.mode || 2 });
          if (a && a.yes) ctx.ui.toast(t(L("Du bist mit {name} in einer Party", "You are in a party with {name}"), { name: a.name }), "success");
          load();
        } }, t(L("{name} fragt: {m}?", "{name} asks: {m}?"), { name: ask.name, m: `${ask.mode || 2}v${ask.mode || 2}` }))
      );
    while (cells.length < 3 && v.parties !== false) cells.push(add(cells.length));
    return h("div", { class: "g-party g-glass" }, h("span", { class: "g-k" }, t(L("Squad", "Party queue"))), h("div", null, cells));
  }

  /** whose account this is, what is still to do on it, and the way back to the own one */
  function account(a, live) {
    const btn = (key, icon, title, run) => h("button", { class: "g-who add", "data-focus-key": key, disabled: live ? true : null, onclick: run }, ctx.icon(icon, 20), " ", t(title));
    return h("div", { class: "g-party g-glass rk-acc" }, h("span", { class: "g-k" }, t(L("Fremdes Konto", "Somebody else's account"))),
      h("div", null, h("div", { class: "g-who" }, h("span", { class: "g-pic" }, ctx.icon("user", 24)), h("span", null, h("b", null, a.name), h("small", { class: a.heat >= 70 ? "g-down" : "" }, a.short || ""))),
        btn("ranked/acc/chat", "chat", L("Auftrag", "The job"), () => RLC.boosting.open()), btn("ranked/acc/back", "back", L("Mein Konto", "My account"), () => RLC.boosting.back().then(() => ((asked = 0), load())))));
  }

  /** the job in numbers, under the playlist */
  const jobPanel = (j) =>
    h("div", { class: "g-panel g-glass mv rk-job", style: { "--i": 2 } }, h("span", { class: "g-k g-kk" }, `${j.fromName} → ${j.toName}`),
      ig.meter(L("Fortschritt", "Progress"), j.share, t(L("Noch {n} MMR", "{n} MMR to go"), { n: j.left })), ig.meter(L("Auffälligkeit", "Attention"), j.heat / 100, RLC.boosting.heatName(j.heat), true),
      ig.kv([[L("Bezahlung", "Payment"), RLC.boosting.pay(j.pay), "good"], [L("Frist", "Deadline"), t(j.days === 1 ? L("1 Tag", "1 day") : L("{n} Tage", "{n} days"), { n: j.days }), j.days <= 1 ? "bad" : ""], [L("Siege – Niederlagen", "Wins – losses"), `${j.w} – ${j.l}`]]));

  const find = (v) => R().queue(modeOf(v), null, "rl");
  const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

  /** the way to the extra modes (p-extra.js), below the playlists */
  function extraBtn() {
    const b = ig.btn2("ranked/extras", "shuffle", L("Extra-Modi", "Extra Modes"), () => ig.extrasPage());
    b.classList.add("g-glass"); // it stands alone over the arena
    return h("div", { class: "rk-extra mv" }, b);
  }

  /** the whole page; live: the search that is on ({ mode, t0 }) */
  function page(el, v, live) {
    if (live) mode = live.mode;
    const m = modeOf(v);
    const s = v.ranked;
    const why = blocked(v, m);
    const region = (v.modes[m] || {}).region;
    el.classList.add("g-two");
    el.append(ig.head("Ranked", s ? [`${t(L("Saison", "Season"))} ${R().noOf(s)}`, R().seasonEnds(s)].join(" • ") : "", () => (live ? R().leaveQueue() : ig.goBack()), live ? L("Suche abbrechen", "Cancel search") : null));
    const acc = other(v);
    el.append(acc ? account(acc, live) : party(v));
    const rt = typeof RLC !== "undefined" && !acc ? RLC.rankedTournaments : null;
    const rtCard = rt && typeof rt.renderIngameCard === "function" ? safe(() => rt.renderIngameCard(ig, v, live), null) : null;
    el.append(h("div", { class: "g-left" }, ig.sec(L("Playlist wählen", "Choose playlist")), h("div", { class: ["g-cards", rtCard && "g-tight", rtCard && "g-4pack"] }, [...(acc ? [acc.mode] : MODES).map((x, i) => playlist(v, x, i, live, !!rtCard)), rtCard]), acc && acc.job ? jobPanel(acc.job) : null, !live && !acc && (v.extras || []).length && ig.extrasPage ? extraBtn() : null));
    el.append(h("div", { class: "g-right" }, ig.sec(L("Deine Übersicht", "Competitive overview")), overview(v)));
    const time = h("span", null, live ? clock(Date.now() - live.t0) : "");
    if (live) {
      const tick = setInterval(() => (time.isConnected ? (time.textContent = clock(Date.now() - live.t0)) : clearInterval(tick)), 250);
    }
    const mates = (v.party && v.party.mates) || [];
    const rtShort = rt && typeof rt.blockShort === "function" ? safe(() => rt.blockShort(), "") : "";
    const rtLive = !live && rt && typeof rt.liveJoinState === "function" ? safe(() => rt.liveJoinState(), null) : null;
    // found, and not played yet (closed, or Rocket League did not start): it comes first, and says so
    const waits = !live && v.pending ? v.pending : null;
    const b = waits ? ig.bar(
      [t(L("Dein Match wartet noch", "Your match is still waiting")), h("strong", null, t(L("gegen {n}", "vs {n}"), { n: (waits.opps || []).map((x) => x.name).join(", ") }))],
      { key: "ranked/find", title: L("Zum Match", "To the match"), icon: "play", first: true, sub: waits.extra ? R().modeLine(waits) : nameOf(waits.mode), run: () => R().queue(waits.mode, null, "rl", waits.extra) }
    ) : rtLive ? ig.bar(
      [
        [t(L("Turnier läuft: ", "Tournament LIVE: ")), h("strong", null, rtLive.label)],
        rtLive.deadlineNode ? [t(L("Beitrittszeit: ", "Join timer: ")), rtLive.deadlineNode] : [t(L("Runde: ", "Round: ")), h("strong", null, rtLive.round || "LIVE")],
      ],
      {
        key: "ranked/find",
        title: L("Match beitreten", "Join the match"),
        icon: "play",
        first: true,
        sub: rtLive.subNode || rtLive.label,
        run: () => rt.joinLive(),
      }
    ) : ig.bar(
      [[t(L("Du spielst mit: ", "Queueing with: ")), h("strong", null, mates.length ? mates.map((x) => x.name).join(", ") : t(L("allein", "solo")))], v.warn ? h("em", { class: "g-down" }, t(v.warn === "burnout" ? L("Burnout droht", "Burnout ahead") : L("Du bist müde", "You are tired"))) : region && !v.road ? [t(L("Region: ", "Region: ")), ig.homePing(v, region) || h("strong", null, String(region).toUpperCase())] : null, v.road ? [t(L("Heute übrig: ", "Left today: ")), h("strong", null, `${v.road.left} / ${v.road.of}`)] : null],
      live
        ? { key: "ranked/find", title: L("Abbrechen", "Cancel"), icon: "close", busy: true, first: true, sub: h("span", null, t(L("Suche ", "Searching ")), nameOf(m), " · ", time), run: () => R().leaveQueue() }
        : { key: "ranked/find", title: L("Match suchen", "Find match"), icon: "search", off: !!why, sub: capped(v) ? L("Limit für heute erreicht", "Limit for today reached") : rtShort || why || nameOf(m), run: () => find(v) }
    );
    // now and then there is more: Leave Tournament (when live), Ranked Tournaments, scrims, or co-op host
    const more = [
      rtLive && rt && typeof rt.leaveLive === "function" ? ig.btn2("ranked/tourney-leave", "close", L("Turnier verlassen", "Leave tournament"), () => rt.leaveLive()) : null,
      !rtLive && rt && typeof rt.open === "function" ? ig.btn2("ranked/tournaments", "trophy", rt.barNode ? rt.barNode() : (rt.barLabel ? rt.barLabel() : L("Turniere", "Tournaments")), () => rt.open()) : null,
      v.scrims && v.scrims.on && (v.scrims.offers.length || v.scrims.next) ? ig.btn2("ranked/scrims", "dumbbell", v.scrims.next && v.scrims.next.today ? L("Scrim heute", "Scrim today") : L("Scrims", "Scrims"), () => ig.scrimsPage()) : null,
      v.coopFriend ? ig.btn2("ranked/host", "users", t(L("Bei {host}", "With {host}"), { host: v.coopFriend.host || "?" }), () => ig.rankedHost()) : null,
    ].filter(Boolean);
    if (!live) for (const x of more) b.insertBefore(x, b.lastChild);
    else b.insertBefore(ig.freeBtn(), b.lastChild), ig.search({ mode: m, t0: live.t0, el: b, free: live.free });
    el.append(b);
  }

  /** the first time: where the climb starts */
  function begin(el, v) {
    const opt = (tier, title, line, i, art) => ig.card({ key: "ranked/start/" + tier, i, first: !i, art: R().emblem(art, 104), title, lines: [line], side: t(L("Wählen", "Select")), run: () => R().start(tier).then(load) });
    const { skill: by, picks: at } = R().startPicks(v);
    el.append(ig.head("Ranked", t(L("{n} Platzierungsspiele je Playlist, dann steht dein Rang", "{n} placement matches per playlist, then your rank shows"), { n: v.placements }), () => ig.goBack()));
    el.append(
      h("div", { class: "g-left" }, ig.sec(L("Wo fängst du an?", "Where do you start?")), h("div", { class: "g-cards g-tight" }, [opt("skill", L("Nach meinem Können", "By my skill"), t(L("Etwa {r}, aus deinem Rating", "About {r}, from your rating"), { r: R().rankLabel(by, 0, false) }), 0, by), ...[L("Ruhiger Einstieg", "A gentle start"), L("Wie viele Profis privat", "Like many pros in private"), L("Direkt oben mitspielen", "Straight into the top")].map((line, i) => opt(at[i], R().rankLabel(at[i], 0, false), line, i + 1, at[i]))]))
    );
  }

  // another account was signed in or out (plugin boosting): not in five seconds, now
  RLC.ingame = Object.assign(RLC.ingame || {}, { rankedAgain: () => load() });
  ig.screens.set("tab/ranked.play", {
    shot: "ranked",
    bare: true,
    when: () => !!R(),
    sig: () => {
      if (!ctx.ig.away && Date.now() - asked > 5000) load();
      const rtSig = typeof RLC !== "undefined" && RLC.rankedTournaments && typeof RLC.rankedTournaments.sig === "function" ? safe(() => RLC.rankedTournaments.sig(), "") : "";
      return JSON.stringify([view && [view.modes, view.party, view.rl, view.ranked && view.ranked.left, view.started, (view.log || []).length, view.pending && view.pending.id, view.simsLeft, view.road, view.coopFriend, view.invites, view.scrims, view.warn, view.extras, view.boost && view.boost.id, (other(view) || {}).line, (other(view) || {}).heat], mode, ig.worn(), ctx.settings.get("showPing"), rtSig, typeof RLC !== "undefined" && RLC.careerEvents ? RLC.careerEvents.blockReason() : ""]);
    },
    draw(el) {
      const v = view;
      if (!v) {
        el.append(ig.head("Ranked", L("Lädt …", "Loading …"), () => ig.goBack()));
        return load();
      }
      if (v.career !== "player" || v.error) {
        const rt = typeof RLC !== "undefined" ? RLC.rankedTournaments : null;
        el.append(ig.head("Ranked", v.error ? R().errText(v.error) : L("Als Manager hast du keinen eigenen Ranked-Account", "As a manager you have no ranked account of your own"), () => ig.goBack()));
        if (!v.error && rt && typeof rt.open === "function") {
          el.append(h("div", { class: "g-left" }, ig.sec(L("Turnier-Scouting", "Tournament Scouting")), h("div", { class: "g-cards" }, [rt.renderIngameCard(ig, v, null)])));
        }
        return;
      }
      if (v.coopFriend && v.coopFriend.kind !== "career") return ig.rankedGuest(el, v);
      if (!v.started) return begin(el, v);
      page(el, v, null);
    },
    back: () => ig.goBack(),
    action: (a) => {
      if (a !== "aux" || !view || !view.started || (view.coopFriend && view.coopFriend.kind !== "career")) return false;
      const why = view.pending ? "" : blocked(view, modeOf(view));
      if (why) ctx.ui.toast(why, "info");
      else find(view);
      return true;
    },
    hints: () => [["confirm", L("Wählen", "Select")], ...(view && view.coopFriend && view.coopFriend.kind !== "career" ? [] : [["aux", L("Match suchen", "Find match")]]), ["back", L("Menü", "Menu")], ...(RLC.shell.sideAvailable ? [["menuR", L("Freunde", "Friends")]] : [])],
  });
  ig.rankedPage = page;
  ig.rankedLoad = load;
  /** extra: the id of an extra mode (ranked/playlists.js) */
  ig.rankedName = (m, extra) => (extra ? R().modeTag({ mode: m, extra }).toUpperCase() : bigName(m));
};
