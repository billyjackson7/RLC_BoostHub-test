"use strict";

/**
 * Career setup (game window): the game's new-career screens as one guided setup.
 *
 *  - a step bar over every step (Career, Year, Team, Details): where you are, what comes, a click goes back
 *  - the first two steps as a page of our own (start-flow.js): manager or player, then the way and the year
 *  - Road to Pro, a player's way without a club (a career from zero, as a free agent). The
 *    club step becomes "Region" (only that region's clubs scout you; no club to pick), the start step makes your own
 *    player (no pros of a club to play as, a lower start). The game still makes the career from a club: the weakest of
 *    the region, which road-to-pro leaves at once for its free agent side.
 *  - on the club step: "Your own team": a name, a tag, two colours and your players (your friends; in a player
 *    career you join them yourself), saved as an org of "My world" (world-plus) and picked at once
 *  - on the start step, under the game's own fields: the career's most important settings (season calendar, money,
 *    start budget, roster lock, match length, human-like bots) and, beside the difficulty, the rank the
 *    opponents play like at that difficulty (bot-tuning's estimate)
 *
 * The game's screens, fields and its start button stay the game's: this only adds to them.
 */

// ------------------------------------------------------------------ Road to Pro: the game's markup, reworked (pure)

/** the club step as the region step: no club card, the road's panel for the club's columns, the button's words */
function regionStep(html, panel, label) {
  if (typeof html !== "string") return html;
  let out = html.replace('class="pre pick"', 'class="pre pick rlc-rtp-pick"');
  out = out.replace(/<div class="pick-club">[\s\S]*?(<div class="pick-league">)/, "$1");
  const mid = out.indexOf('<div class="pick-mid">');
  const foot = out.indexOf('<div class="pick-foot">');
  if (mid >= 0 && foot > mid) out = out.slice(0, mid) + panel + out.slice(foot);
  return out.replace(/(<button class="btn primary" data-action="pre-pick">)[\s\S]*?(<\/button>)/, (m, a, b) => a + label + b);
}

/** the index of the region's weakest club (the one the game makes a Road to Pro career from), -1 for none */
function weakestClub(clubs) {
  let best = -1;
  (clubs || []).forEach((c, i) => {
    if (!c || !Number.isFinite(Number(c.strength))) return;
    if (best < 0 || Number(c.strength) < Number(clubs[best].strength)) best = i;
  });
  return best;
}

/**
 * The game stands on the club step and nobody was asked for the mode. Two ways lead there:
 *  - "mode": "New career" out of a running career (Saves > New career) opens the club step at once, in every version
 *    of the game; without a career open nobody gets there (a friend's report, 2026-12-25)
 *  - "old": an RL Career Hub without the player career (before 0.2.0-beta.34) has no mode step at all
 * @param {{ step: string, was: string, career: boolean, modes: boolean, left: boolean }} at
 *   was: the step drawn before; modes: the game has a mode step; left: "New career" was pressed in a career
 * @returns {""|"mode"|"old"}
 */
function modeMissed(at) {
  if (at.career || at.step !== "club") return "";
  if (at.modes) return at.left ? "mode" : "";
  return ["club", "start"].includes(at.was) ? "" : "old";
}

module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  // the language as the window texts have it: ctx.t of a { de, en } pair says which one is used
  const de = () => ctx.t({ de: "de", en: "en" }) === "de";
  const tx = (d, e) => ctx.t({ de: d, en: e }); // through the language packs too, not only German and English
  const L = (/** @type {string} */ d, /** @type {string} */ e) => ({ de: d, en: e });
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const get = (n) => (ctx.game.has(n) ? ctx.game.get(n) : undefined);

  // the own-team form lives in an overlay (its own styles: the manifest's go to the game's page)
  ctx.ui.addStyle(`
.rlc-setup-team { display: grid; grid-template-columns: 1fr 120px 140px; gap: 12px; }
.rlc-setup-field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--rlc-text-dim, #a3a6ad); font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
.rlc-setup-colors { display: flex; gap: 8px; }
.rlc-setup-colors input { width: 56px; height: 38px; border: 1px solid var(--rlc-line-1, #2c313a); border-radius: 8px; background: none; padding: 2px; }
.rlc-setup-region { margin: 12px 0 8px; color: var(--rlc-text-dim, #a3a6ad); font-size: 13px; }
.rlc-setup-players { display: flex; flex-direction: column; gap: 8px; }
.rlc-setup-player { display: grid; grid-template-columns: 60px 1fr 180px 34px; align-items: center; gap: 12px; }
.rlc-setup-slot { font-weight: 800; color: var(--rlc-gold-2, #f2cf83); font-size: 13px; }
.rlc-setup-player b { text-align: right; }
.rlc-setup-player input[type=range] { width: 100%; accent-color: #e5b453; }
.rlc-setup-team .rlc-input { width: 100%; box-sizing: border-box; min-width: 0; }
`);

  // who you are, the way and the year (start-flow.js)
  const flow = ctx.startFlow;

  // the choices of the start step (sent to main.js with the game's start button)
  const sel = {
    rlBots: "off",
    money: "normal",
    startMoney: 0,
    rosterLock: false,
    matchLength: 5,
    humanBots: true,
    creatorPath: false,
    creatorOnly: false,
    titlesLock: false,
    rtpHype: 0,
    items: "all",
    roadToPro: false,
    rtpPacing: "realistic",
    rtpSubRegion: "UK",
    rtpMmr1: 1170,
    rtpMmr2: 1450,
    rtpMmr3: 1435,
  };

  // Auto-translate MMR -> Rank + Division for the Road to Pro start sliders (ranked/limits.js, as everywhere)
  const MMR_TIERS = [
    "Bronze I", "Bronze II", "Bronze III",
    "Silver I", "Silver II", "Silver III",
    "Gold I", "Gold II", "Gold III",
    "Platinum I", "Platinum II", "Platinum III",
    "Diamond I", "Diamond II", "Diamond III",
    "Champion I", "Champion II", "Champion III",
    "Grand Champion I", "Grand Champion II", "Grand Champion III",
    "Supersonic Legend",
  ];
  const limits = () => (typeof require === "function" ? require("../ranked/limits") : RLC.rankLimits);
  const ROMAN_DIV = ["", "I", "II", "III", "IV"];
  function mmrLabel(mmr, mode) {
    const v = Math.max(0, Number(mmr) || 0);
    const { i, div } = limits().place(limits().rows(mode), v);
    return `${v} MMR · ${MMR_TIERS[i]}${div ? ` · Div ${ROMAN_DIV[div]}` : ""}`;
  }
  // Road to Pro's start strength: one step under 50 is "Unranked" (sel.rtpHype 0)
  const NO_START = 49;
  const startOf = (/** @type {any} */ v) => (Number(v) > NO_START ? Math.min(92, Math.round(Number(v))) : 0);
  function startLabel(/** @type {number} */ v) {
    if (!v) return tx("Ohne Bewertung · Realistischer Modus", "Unranked · Realistic Mode");
    return `${v} · ${v >= 87 ? tx("Wunderkind", "Prodigy") : v >= 77 ? tx("Grosses Talent", "Big talent") : v >= 67 ? tx("Man spricht über dich", "People talk about you") : tx("Lokales Talent", "Local talent")}`;
  }
  function startNote(/** @type {number} */ v) {
    if (!v) return tx("Niemand kennt dich: Die Scouts urteilen nur nach deinen Matches und Resultaten.", "Nobody knows you: scouts judge you by your matches and results only.");
    // (the MMR a name like that should have, as the scouts count it: road-to-pro standing.js hypeGame)
    const rank = mmrLabel(1450 + (v - 60) * 20, 2).split(" · ")[1];
    return ctx.t(
      v >= 87
        ? L("Die Top-Clubs schauen sofort hin, aber sie erwarten Siege auf dem Niveau von {rank}. Wer dort oft verliert, fällt weit. Im Spiel steht am Anfang trotzdem UNRATED.", "The top clubs look at once, but they expect wins at {rank} level. Losing a lot there means a deep fall. In the game it still says UNRATED at first.")
        : L("Die Scouts trauen dir mehr zu und erwarten etwa {rank}. Wer oft verliert, fällt darunter. Im Spiel steht am Anfang trotzdem UNRATED.", "Scouts expect more of you, about {rank}. Losing a lot takes you below it. In the game it still says UNRATED at first."),
      { rank }
    );
  }
  const SUB_BY_REGION = {
    eu: ["UK", "France", "CIS", "DACH", "Iberia", "Nordics"],
    na: ["US-East", "US-West", "Canada", "Mexico"],
    sam: ["Brazil", "Argentina", "Chile"],
    mena: ["Saudi Arabia", "UAE", "Egypt"],
    oce: ["Australia", "New Zealand"],
    apac: ["Japan", "Korea", "SEA"],
    ssa: ["South Africa", "Kenya", "Nigeria"],
  };

  // Road to Pro picked on the mode step: also on <html data-rlc-road-to-pro> (play-as-pro and the styles read it)
  let rtp = false;
  /** the same start without a club, for a career as nothing but a creator (plugin "creator-path") */
  let creator = false;
  const wayName = () => (creator ? "Creator" : "Road to Pro");
  const AUTO_NAME = /^(Road to Pro|Creator)( ·|$)/;
  let drawn = ""; // the step of the last draw, "" while a career is open
  let rtpRated = false; // the lower start rating was put in once
  function setRtp(on, asCreator = false) {
    on = !!on;
    // (the name of the other way goes: the start step writes its own)
    if (on && rtp && creator !== asCreator && AUTO_NAME.test(String(get("preSaveName") || ""))) ctx.game.set("preSaveNameAuto", true);
    creator = on && asCreator;
    sel.creatorOnly = creator;
    if (on && !rtp) rtpRated = false;
    // another mode after all: the save gets the game's own name again
    if (!on && rtp && AUTO_NAME.test(String(get("preSaveName") || ""))) ctx.game.set("preSaveNameAuto", true);
    rtp = on;
    sel.roadToPro = on;
    if (on) document.documentElement.setAttribute("data-rlc-road-to-pro", "1");
    else document.documentElement.removeAttribute("data-rlc-road-to-pro");
  }
  /** Road to Pro's start rating: below the game's usual 60 (an unknown no club would take yet) */
  const RTP_RATING = 50;
  let ranks = null; // difficulty id -> { low, mid, high } (rank names)
  let ranksAsked = false;
  function loadRanks() {
    if (ranksAsked) return;
    ranksAsked = true;
    ctx
      .invoke("ranks")
      .then((r) => {
        if (!r || !r.ok) return;
        ranks = {};
        for (const d of r.list || []) ranks[d.id] = d;
        sel.humanBots = r.humanBots !== false;
        if (get("preStep") === "start") ctx.game.render();
      })
      .catch(() => {});
  }
  const rankName = (r) => (r && r.name ? ctx.t(r.name) : "?");

  // ------------------------------------------------------------------ the step bar

  const STEPS = [
    { id: "role", steps: ["career", "mode"], label: () => tx("Karriere", "Career") },
    { id: "year", steps: [], label: () => tx("Jahr", "Year") },
    { id: "club", steps: ["club"], label: () => (rtp || (flow.past && flow.clubless(flow.s.path)) ? tx("Region", "Region") : tx("Team", "Team")) },
    { id: "start", steps: ["start"], label: () => tx("Details", "Details") },
  ];
  /** where the setup is: a recorded season has its own club and detail pages (flow.past, plugin "historical") */
  const stepNow = () => {
    const now = get("preStep");
    if (now === "career") return 0;
    if (now === "mode") return flow.past ? (flow.past === "form" ? 3 : 2) : flow.s.step === "year" ? 1 : 0;
    return STEPS.findIndex((s) => s.steps.includes(now));
  };
  /** back to an earlier step, the way the pages' own back buttons go */
  function toStep(i) {
    if (flow.past && flow.toStep) return flow.toStep(i);
    if (i < 2) {
      flow.s.step = i ? "year" : "role";
      ctx.game.set("preStep", "mode");
    } else ctx.game.set("preStep", "club");
    ctx.game.render();
  }
  function stepBar() {
    const at = stepNow();
    if (at < 0) return null;
    const bar = document.createElement("div");
    bar.className = "rlc-setup-steps";
    STEPS.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "rlc-setup-step" + (i === at ? " on" : i < at ? " done" : "");
      b.innerHTML = `<span class="n">${i < at ? "&#10003;" : i + 1}</span><span class="l">${esc(s.label())}</span>`;
      if (i < at) b.addEventListener("click", () => toStep(i));
      else b.disabled = true;
      bar.append(b);
      if (i < STEPS.length - 1) {
        const line = document.createElement("i");
        line.className = "rlc-setup-line" + (i < at ? " done" : "");
        bar.append(line);
      }
    });
    return bar;
  }

  // ------------------------------------------------------------------ your own team (the club step)

  function ownTeamButton() {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rlc-setup-own";
    b.innerHTML = `<span class="plus">+</span><span><b>${esc(tx("Eigenes Team", "Your own team"))}</b><small>${esc(tx("Mit deinen Freunden: Name, Farben, Spieler", "With your friends: name, colours, players"))}</small></span>`;
    b.addEventListener("click", openTeamForm);
    return b;
  }

  function openTeamForm() {
    const region = (get("preRegionNow") && get("preRegionNow")()) || null;
    const player = get("preMode") === "player";
    // a player career: your three friends, you are the fourth (a team has three and a sub); a manager career: three
    // and a sub
    const form = { name: "", tag: "", c1: "#3a7bd5", c2: "#f2c14e", players: [{ name: "", rating: 75 }, { name: "", rating: 75 }, { name: "", rating: 75 }].concat(player ? [] : [{ name: "", rating: 70 }]) };
    const field = (label, input) => h("label", { class: "rlc-setup-field" }, h("span", null, label), input);
    const nameIn = h("input", { class: "rlc-input", maxlength: "32", placeholder: tx("z. B. Nachtschicht", "e.g. Night Shift"), oninput: (e) => (form.name = e.target.value) });
    const tagIn = h("input", { class: "rlc-input", maxlength: "4", placeholder: "NS", oninput: (e) => (form.tag = e.target.value) });
    const c1 = h("input", { type: "color", value: form.c1, oninput: (e) => (form.c1 = e.target.value) });
    const c2 = h("input", { type: "color", value: form.c2, oninput: (e) => (form.c2 = e.target.value) });
    const rows = form.players.map((p, i) => {
      const out = h("b", { class: "num" }, String(p.rating));
      return h(
        "div",
        { class: "rlc-setup-player" },
        h("span", { class: "rlc-setup-slot" }, i < 3 ? String(i + 1) : tx("Ersatz", "Sub")),
        h("input", { class: "rlc-input", maxlength: "24", placeholder: i < 3 ? tx("Spielername", "Player name") : tx("Ersatzspieler (optional)", "Substitute (optional)"), oninput: (e) => (p.name = e.target.value) }),
        h("input", {
          type: "range",
          min: "50",
          max: "95",
          value: String(p.rating),
          oninput: (e) => {
            p.rating = Number(e.target.value);
            out.textContent = String(p.rating);
          },
        }),
        out
      );
    });
    ctx.ui.overlay({
      kind: "wide",
      kicker: tx("Karriere einrichten", "Career setup"),
      title: tx("Dein eigenes Team", "Your own team"),
      text: player
        ? tx("Trag deine drei Freunde ein. Du selbst kommst beim Start als vierter dazu. Heisst ein Freund wie ein Profi, wechselt dieser Profi in dein Team.", "Enter your three friends. You join as the fourth at the start. If a friend has a pro's name, that pro joins your team.")
        : tx("Trag deine Spieler ein: drei und einen Ersatz. Die Stärke zählt für die Simulation und die Bots. Heisst einer wie ein Profi, wechselt dieser Profi in dein Team.", "Enter your players: three and a substitute. The strength counts for the simulation and the bots. If one has a pro's name, that pro joins your team."),
      render(body) {
        body.append(
          h("div", { class: "rlc-setup-team" }, field(tx("Teamname", "Team name"), nameIn), field(tx("Kürzel", "Tag"), tagIn), field(tx("Farben", "Colours"), h("span", { class: "rlc-setup-colors" }, c1, c2))),
          h("div", { class: "rlc-setup-region" }, tx("Region: ", "Region: "), h("b", null, region ? region.name : "?")),
          h("div", { class: "rlc-setup-players" }, rows)
        );
        setTimeout(() => nameIn.focus(), 60);
      },
      buttons: [
        { label: tx("Abbrechen", "Cancel"), value: false },
        {
          label: tx("Team erstellen", "Create team"),
          kind: "gold",
          onClick: async () => {
            const players = form.players.filter((p) => p.name.trim());
            if (form.name.trim().length < 2) return ctx.ui.toast(tx("Gib deinem Team einen Namen.", "Give your team a name."), "error"), false;
            if (players.length < 3) return ctx.ui.toast(tx("Ein Team braucht mindestens drei Spieler.", "A team needs at least three players."), "error"), false;
            // two of the same name would be one player twice
            const twice = players.find((p, i) => players.some((x, k) => k < i && x.name.trim().toLowerCase() === p.name.trim().toLowerCase()));
            if (twice) return ctx.ui.toast(ctx.t({ de: "«{n}» steht zweimal da.", en: "\"{n}\" is there twice." }, { n: twice.name.trim() }), "error"), false;
            // refused (the name is taken): the window stays, with everything that was typed
            return saveTeam({ name: form.name.trim(), tag: form.tag, region: region ? region.id : "", colors: [form.c1, form.c2], players });
          },
        },
      ],
    });
  }

  /** @returns {Promise<boolean>} false: refused, the player has read why */
  async function saveTeam(team) {
    let r;
    try {
      r = await ctx.invoke("saveTeam", team);
    } catch (e) {
      r = { ok: false };
    }
    if (!r || r.ok === false) {
      const m = r && r.message ? ctx.t(r.message) : tx("Das Team konnte nicht erstellt werden.", "The team could not be created.");
      ctx.ui.toast(m, "error");
      return false;
    }
    takeTeam(team).catch((e) => ctx.log.warn("your own team was made, but could not be picked:", e));
    return true;
  }
  /** the clubs again (world-plus puts your org into the new-career world), then yours picked */
  async function takeTeam(team) {
    ctx.game.set("preRegions", null);
    const load = get("loadPreClubs");
    if (typeof load === "function") await load();
    const regions = get("preRegions") || [];
    let at = null;
    for (let ri = 0; ri < regions.length; ri++) {
      const ci = (regions[ri].clubs || []).findIndex((c) => c && String(c.name).toLowerCase() === team.name.toLowerCase());
      if (ci >= 0) {
        ctx.game.set("preRegion", ri);
        ctx.game.set("preClub", ci);
        at = [ri, ci];
        break;
      }
    }
    ctx.game.render();
    // the menu inside Rocket League goes on with it at once
    const inside = typeof RLC !== "undefined" && RLC.ingame && RLC.ingame.teamMade;
    if (at && inside) inside(at[0], at[1]);
    ctx.ui.toast(tx(`«${team.name}» ist bereit.`, `"${team.name}" is ready.`));
  }

  // ------------------------------------------------------------------ Road to Pro: the mode tile, the region step

  const regionNow = () => {
    const regions = get("preRegions") || [];
    return regions[get("preRegion")] || null;
  };

  /** clubs for the manager, faces for the player: the game's own pictures */
  const roleArt = (id) =>
    id === "manager"
      ? `<span class="rlc-sf-fan">${["NRG.png", "GentleMates.svg", "TeamVitality.png", "TeamFalcons.png", "FURIA.png"].map((n) => `<img src="logos/${n}" alt="">`).join("")}</span>`
      : `<span class="rlc-sf-faces">${[["Atow", "68% 41%"], ["Vatira", "52% 41%"], ["zen", "55% 31%"]].map(([n, at]) => `<i style="background-image:url('players/${n}.jpg');background-position:${at}"></i>`).join("")}</span>`;

  /** the page of the first two steps: who you are, then the way and the year. back: the game's own back button */
  function startPage(back) {
    const s = flow.s;
    const y = flow.now();
    const btn = (cls, attrs, inner) => `<button type="button" class="${cls}" ${attrs}>${inner}</button>`;
    const pick = (what, id, cls, inner, on) => btn(cls + (on ? " on" : ""), `data-rlc-sf="${what}" data-id="${id}" data-focus-key="sf/${what}/${id}" aria-pressed="${!!on}"${on && what === "year" ? ' data-focus-default="1"' : ""}`, inner);
    const head = (k, title) => `<header class="rlc-sf-head"><small>${esc(k)}</small><h1>${esc(title)}</h1></header>`;
    if (s.step === "role")
      return (
        `<div class="pm rlc-sf role"><div class="rlc-sf-wrap">${head(tx("Neue Karriere", "New career"), tx("Wer willst du sein?", "Who do you want to be?"))}` +
        `<div class="rlc-sf-roles">${flow.ROLES.map((r) => pick("role", r.id, "rlc-sf-role " + r.id, `<span class="rlc-sf-art" aria-hidden="true">${roleArt(r.id)}</span><span class="rlc-sf-say"><b>${esc(ctx.t(r.title))}</b><em>${esc(ctx.t(r.line))}</em><span>${esc(ctx.t(r.text))}</span></span>`, false)).join("")}</div>` +
        `<footer class="rlc-sf-foot">${back}${btn("btn ghost rlc-sf-back", 'data-rlc-sf="door" data-focus-key="sf/door"', esc(tx("Zurück", "Back")))}</footer></div></div>`
      );
    const a = flow.about();
    const player = s.role === "player";
    return (
      `<div class="pm rlc-sf year"><div class="rlc-sf-wrap">${head(tx(player ? "Spielerkarriere" : "Managerkarriere", player ? "Player career" : "Manager career"), ctx.t(flow.question()))}` +
      (player ? `<div class="rlc-sf-paths">${flow.PATHS.map((p) => pick("path", p.id, "rlc-sf-path", `<b>${esc(ctx.t(p.title))}</b><span>${esc(ctx.t(p.line))}</span>`, s.path === p.id)).join("")}</div>` : "") +
      `<div class="rlc-sf-body"><div class="rlc-sf-years">${flow.years().map((x) => pick("year", x.year, "rlc-sf-year" + (x.today ? " today" : ""), `<b>${x.year}</b><span>${esc(flow.label(x))}</span>`, x.year === y.year)).join("")}</div>` +
      `<section class="rlc-sf-about"><h2>${esc(a.title)}</h2>` +
      (y.seasons.length > 1 ? `<div class="rlc-sf-halves">${y.seasons.map((x, i) => pick("half", i, "rlc-sf-half", esc(x.label), i === s.half)).join("")}</div>` : "") +
      (flow.worlds().length ? `<label class="rlc-sf-world"><span>${esc(ctx.t(flow.WORLD))}</span><select class="pre-select" data-rlc-sf-world="1" data-focus-key="sf/world">${[{ id: "", name: ctx.t(flow.REAL) }, ...flow.worlds()].map((w) => `<option value="${esc(w.id)}"${w.id === ((flow.world() || {}).id || "") ? " selected" : ""}>${esc(w.name)}</option>`).join("")}</select></label>` : "") +
      `<p>${esc(a.text)}</p><dl>${a.rows.map(([k, v]) => `<div><dt>${esc(ctx.t(k))}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>${a.end ? `<p class="rlc-sf-end">${esc(a.end)}</p>` : ""}</section></div>` +
      `<footer class="rlc-sf-foot">${btn("pre-back", 'data-rlc-sf="back"', "")}${btn("btn ghost rlc-sf-back", 'data-rlc-sf="back" data-focus-key="sf/back"', esc(tx("Zurück", "Back")))}${btn("btn primary rlc-sf-go", 'data-rlc-sf="go" data-focus-key="sf/go"', esc(ctx.t(flow.onward())))}</footer></div></div>`
    );
  }
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target && e.target.closest ? e.target.closest("[data-rlc-sf]") : null;
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const what = b.getAttribute("data-rlc-sf");
      const id = b.getAttribute("data-id");
      if (what === "role") flow.role(id);
      else if (what === "path") flow.set({ path: id });
      // the picked year pressed again goes on, like a double click
      else if (what === "year") Number(id) === flow.s.year && e.detail !== 1 ? flow.go() : flow.set({ year: Number(id), half: 0 });
      else if (what === "half") flow.set({ half: Number(id) });
      else if (what === "back") flow.back();
      else if (what === "door") (document.querySelector("#app .rlc-sf .pre-back") || b).click();
      else if (what === "go") flow.go();
    },
    true
  );
  document.addEventListener("change", (e) => {
    const el = /** @type {any} */ (e.target);
    if (el && el.matches && el.matches("[data-rlc-sf-world]")) flow.set({ world: el.value });
  });
  flow.seen.push(() => {
    if (get("preStep") === "mode" && !(get("S") || {}).career) ctx.game.render();
  });
  flow.tools = { mmrLabel, startLabel, startNote, startOf, NO_START, subRegions: (/** @type {string} */ region) => SUB_BY_REGION[/^apac/.test(region) ? "apac" : region] || SUB_BY_REGION.eu };

  /** the club the game makes the career from: the weakest of the region (road-to-pro takes you out of it at once) */
  function pickStartClub() {
    const r = regionNow();
    const best = weakestClub((r && r.clubs) || []);
    if (best >= 0 && get("preClub") !== best) ctx.game.set("preClub", best);
  }

  function rtpPanel() {
    const r = regionNow();
    const region = r ? r.name : tx("deiner Region", "your region");
    const n = r && r.clubs ? r.clubs.length : 0;
    const step = (title, text) => `<li><b>${esc(title)}</b><span>${esc(text)}</span></li>`;
    if (creator)
      return (
        '<div class="rlc-rtp-panel">' +
        `<div class="rlc-rtp-k">${esc(tx("Creator", "Creator"))}</div>` +
        `<div class="pick-h">${tx("Dein Kanal,<br>deine Karriere", "Your channel,<br>your career")}</div>` +
        `<p class="rlc-rtp-lead">${esc(tx(`Du startest in ${region} mit einem kleinen Kanal. Kein Verein, keine Pflichtspiele.`, `You start in ${region} with a small channel. No club, no match days.`))}</p>` +
        '<ol class="rlc-rtp-steps">' +
        step(tx("Hochladen und live gehen", "Upload and go live"), tx("YouTube, Twitch und BoosTok machen dich bekannt.", "YouTube, Twitch and BoosTok make you known.")) +
        step(tx("Content-Vertrag", "Content contract"), tx("Ab 2000 Followern wollen dich Clubs als Creator.", "From 2000 followers on clubs want you as a creator.")) +
        step(tx("Star der Szene", "Star of the scene"), tx("Co-Streams der RLCS, Einladungen zu Majors, Creator des Jahres.", "Co-streams of the RLCS, invitations to Majors, creator of the year.")) +
        "</ol>" +
        `<p class="rlc-rtp-note">${esc(tx("Ranked und Cups spielst du zum Spass. Profi werden kannst du später immer noch.", "Ranked and cups are for fun. You can still become a pro later."))}</p>` +
        "</div>"
      );
    return (
      '<div class="rlc-rtp-panel">' +
      '<div class="rlc-rtp-k">Road to Pro</div>' +
      `<div class="pick-h">${tx("Vom Niemand<br>zum Profi", "From nobody<br>to pro")}</div>` +
      `<p class="rlc-rtp-lead">${esc(tx(`Du startest ohne Verein in ${region}. Kein Team, kein Lohn: nur du und die Rangliste.`, `You start without a club in ${region}. No team, no wage: just you and the ladder.`))}</p>` +
      '<ol class="rlc-rtp-steps">' +
      step(tx("Ranked spielen", "Play ranked"), tx("Platzierungsspiele, dann aufsteigen. 2v2 und 3v3 zählen am meisten.", "Placement matches, then climb. 2v2 and 3v3 count most.")) +
      step(tx("Gesehen werden", "Get seen"), n ? tx(`Die ${n} Vereine von ${region} schauen auf die Rangliste. Liegst du nah an ihren Stammspielern, laden sie dich ein.`, `The ${n} clubs of ${region} watch the ladder. Get close to their starters and they invite you.`) : tx("Die Vereine der Region schauen auf die Rangliste.", "The region's clubs watch the ladder.")) +
      step(tx("Probetraining", "Trial"), tx("Ein Spiel mit zwei ihrer Spieler, in Rocket League oder simuliert.", "One game with two of their players, in Rocket League or simulated.")) +
      step(tx("Unterschreiben", "Sign"), tx("Überzeugst du, kommt ein Vertrag: im Kader oder gleich als Stammspieler.", "Convince them and a contract follows: in the squad or straight in as a starter.")) +
      "</ol>" +
      `<p class="rlc-rtp-note">${esc(tx("Die Region legt fest, wo du startest und welche Vereine dich sehen.", "The region decides where you start and which clubs see you."))}</p>` +
      "</div>"
    );
  }
  const rtpClubHtml = (html) => regionStep(html, rtpPanel(), esc(tx("Deinen Spieler erstellen", "Create your player")));

  /** over the start form: what this career is */
  function rtpBanner() {
    const r = regionNow();
    return (
      '<div class="rlc-rtp-banner">' +
      `<span class="rlc-rtp-k">${esc(wayName())}</span>` +
      `<b>${esc(tx("Dein Spieler", "Your player"))}</b>` +
      `<span>${esc(creator ? tx("Name, Land und Alter sind deine Wahl.", "Name, country and age are yours to pick.") : tx(`Du startest als Free Agent${r ? " in " + r.name : ""}, ohne Verein. Name, Land, Alter und Stärke sind deine Wahl.`, `You start as a free agent${r ? " in " + r.name : ""}, without a club. Name, country, age and strength are yours to pick.`))}</span>` +
      "</div>"
    );
  }

  // ------------------------------------------------------------------ the start step: the career's settings

  function select(key, label, options, note) {
    const cur = String(sel[key]);
    return (
      `<label class="pre-field"><span>${esc(label)}</span><select class="pre-select" data-rlc-setup="${key}">` +
      options.map(([v, l]) => `<option value="${esc(String(v))}"${String(v) === cur ? " selected" : ""}>${esc(l)}</option>`).join("") +
      `</select>${note ? `<div class="pre-note">${esc(note)}</div>` : ""}</label>`
    );
  }
  function rtpStartBlock() {
    if (!rtp) return "";
    // (a creator: where they start in ranked; pace and start strength are about the clubs that are watching)
    const reg = regionNow();
    const regId = String((reg && reg.id) || "eu").toLowerCase();
    const subs = SUB_BY_REGION[regId] || SUB_BY_REGION.eu;
    if (!subs.includes(sel.rtpSubRegion)) sel.rtpSubRegion = subs[0];
    const slider = (key, title, mode, min, max) =>
      `<label class="pre-field rlc-rtp-mmr-field"><span>${esc(title)}</span>` +
      `<div class="rlc-rtp-mmr-row"><input type="range" min="${min}" max="${max}" step="5" value="${sel[key]}" data-rlc-setup="${key}" data-rlc-mmr-mode="${mode}">` +
      `<b class="rlc-rtp-mmr-out" data-rlc-mmr-out="${key}">${esc(mmrLabel(sel[key], mode))}</b></div></label>`;
    return (
      `<div class="rlc-setup-block rlc-rtp-config">` +
      `<div class="rlc-setup-head"><b>${esc(creator ? tx("Dein Start in Ranked", "Your start in ranked") : tx("Road to Pro · Startprofil", "Road to Pro · Starting Profile"))}</b><span>${esc(creator ? "" : tx("Kein Pro-OVR am Start: Teams bewerten dich nach MMR und Ergebnissen.", "No Pro OVR at start: teams evaluate you from MMR, consistency & cups."))}</span></div>` +
      `<div class="rlc-setup-grid"><div class="pre-col">` +
      (creator ? "" : select("rtpPacing", tx("Tempo", "Pacing mode"), [
        ["realistic", tx("Realistic Grind (Gesperrt · 6 Ranked/Tag · 1x)", "Realistic Grind (Locked · 6 ranked/day · 1x)")],
        ["fast", tx("Fast Track (Alle Multiplikatoren offen)", "Fast Track (All multipliers unlocked)")],
      ])) +
      (creator ? "" : `<label class="pre-field rlc-rtp-mmr-field"><span>${esc(tx("Startstärke", "Start strength"))}</span>` +
      `<div class="rlc-rtp-mmr-row"><input type="range" min="${NO_START}" max="92" step="1" value="${sel.rtpHype || NO_START}" data-rlc-setup="rtpHype" data-rlc-start="1">` +
      `<b class="rlc-rtp-mmr-out" data-rlc-mmr-out="rtpHype">${esc(startLabel(sel.rtpHype))}</b></div><div class="pre-note" data-rlc-start-note>${esc(startNote(sel.rtpHype))}</div></label>`) +
      select("rtpSubRegion", tx("Sub-Region", "Sub-region"), subs.map((s) => [s, s])) +
      `</div><div class="pre-col">` +
      slider("rtpMmr1", tx("Start-MMR · 1v1", "Starting Ranked MMR · 1v1"), 1, 810, 1650) +
      slider("rtpMmr2", tx("Start-MMR · 2v2", "Starting Ranked MMR · 2v2"), 2, 835, 2350) +
      slider("rtpMmr3", tx("Start-MMR · 3v3", "Starting Ranked MMR · 3v3"), 3, 835, 2350) +
      `</div></div></div>`
    );
  }

  // ------------------------------------------------------------------ profiles: who one was in another career

  /** @type {any[] | null} */ let known = null; // asked for when the form is drawn the first time
  /** @type {any[]} */ let people = [];
  let chosen = "";
  const kindNow = () => (get("preMode") === "player" || rtp ? "player" : "manager");
  const loadPeople = () => ctx.invoke("profiles").then((/** @type {any} */ l) => ((people = Array.isArray(l) ? l : []), people.length && redraw()), () => {});
  const redraw = () => ctx.game.render && ctx.game.render();
  const REMOVE = "-";
  /** the field over the form: nothing is shown before there is somebody to pick */
  function profileField() {
    if (!known) (known = people), loadPeople();
    const list = people.filter((p) => p.kind === kindNow());
    if (!list.some((p) => p.id === chosen)) chosen = "";
    if (!list.length) return "";
    const said = (/** @type {any} */ p) => [p.name, p.nation, p.presets ? tx(p.presets === 1 ? "1 Auto-Preset" : `${p.presets} Auto-Presets`, p.presets === 1 ? "1 car preset" : `${p.presets} car presets`) : ""].filter(Boolean).join(" · ");
    const option = (/** @type {string} */ v, /** @type {string} */ l) => `<option value="${esc(v)}"${v === chosen ? " selected" : ""}>${esc(l)}</option>`;
    return (
      `<label class="pre-field rlc-profile"><span>${esc(tx("Profil", "Profile"))}</span><select id="pre-profile" class="pre-select">` +
      option("", tx("Neu: alles selbst eingeben", "New: enter everything yourself")) + list.map((p) => option(p.id, said(p))).join("") + (chosen ? option(REMOVE, tx("Dieses Profil löschen …", "Delete this profile …")) : "") +
      `</select><div class="pre-note">${esc(chosen ? tx("Name, Angaben und Auto-Presets kommen mit. Du kannst alles noch ändern.", "Name, details and car presets come along. You can still change everything.") : tx("Nimm Name, Angaben und Auto-Presets aus einer anderen Karriere.", "Take name, details and car presets from another career."))}</div></label>`
    );
  }
  async function pickProfile(/** @type {string} */ v) {
    if (v === REMOVE) {
      const p = people.find((x) => x.id === chosen);
      const yes = p && (await ctx.ui.choice({ title: tx(`Profil «${p.name}» löschen?`, `Delete the profile "${p.name}"?`), text: tx("Deine Karrieren bleiben, wie sie sind.", "Your careers stay as they are."), options: [{ label: tx("Löschen", "Delete"), value: 1 }, { label: tx("Behalten", "Keep it"), value: 0, primary: true }] }));
      if (yes) await ctx.invoke("profileForget", { id: chosen }).catch(() => {}), (chosen = ""), await loadPeople();
      return redraw();
    }
    chosen = v;
    const p = people.find((x) => x.id === v);
    if (p) {
      const put = (/** @type {string} */ name, /** @type {any} */ value) => {
        try {
          if (value != null && value !== "" && ctx.game.has(name)) ctx.game.set(name, value);
        } catch (e) {
          /* this version of the game has no such field */
        }
      };
      put("preName", p.name);
      put("prePronoun", p.pronoun);
      put("preNation", p.nation);
      put("preAge", p.age);
      if (p.kind === "player" && !rtp) put("preRating", p.rating);
    }
    redraw();
  }
  /** what the form says now, for the profile of this career */
  const profileNow = () => ({ kind: kindNow(), name: get("preName"), pronoun: get("prePronoun"), nation: get("preNation"), age: get("preAge"), rating: rtp || kindNow() === "manager" ? null : get("preRating") });
  document.addEventListener("change", (e) => {
    const el = /** @type {any} */ (e.target);
    if (el && el.id === "pre-profile") pickProfile(String(el.value));
  });

  function settingsBlock() {
    const diff = get("preDiff");
    const r = ranks && ranks[diff];
    const hint = r && r.low && r.high ? tx(`Gegner spielen hier etwa wie ${rankName(r.low)} bis ${rankName(r.high)} (Schätzung).`, `Opponents here play about like ${rankName(r.low)} to ${rankName(r.high)} (estimate).`) : "";
    const money = (n) => (n ? `${n.toLocaleString(de() ? "de-CH" : "en-US")} $` : tx("Keins", "None"));
    return (
      rtpStartBlock() +
      `<div class="rlc-setup-block">` +
      `<div class="rlc-setup-head"><b>${esc(tx("Karriere-Einstellungen", "Career settings"))}</b><span>${esc(tx("Alles lässt sich später in den Einstellungen ändern.", "Everything can be changed later in the settings."))}</span></div>` +
      (hint ? `<div class="rlc-setup-hint">${esc(hint)}</div>` : "") +
      `<div class="rlc-setup-grid"><div class="pre-col">` +
      select("money", tx("Geld", "Money"), [["normal", tx("Normal", "Normal")], ["easy", tx("Locker (-15 % Kosten, +15 % Einnahmen)", "Easy (-15% costs, +15% income)")]]) +
      select("startMoney", tx("Finanzspritze zum Start", "Start money"), [0, 25000, 100000, 250000].map((n) => [n, money(n)])) +
      select("items", tx("Items in der Garage", "Items in the garage"), [["all", tx("Alles gehört dir", "Everything is yours")], ["own", tx("Eigenes Inventar: neue Items kaufst du im Shop", "An inventory of your own: buy new items in the shop")]]) +
      (creator ? "" : select("creatorPath", tx("Content Creator", "Content creator"), [["false", tx("Nein, nur Profi", "No, only a pro")], ["true", tx("Ja: mit Creator-Weg, Verträgen und Co-Streams", "Yes: with the creator path, contracts and co-streams")]])) +
      `</div><div class="pre-col">` +
      select("rosterLock", tx("Kader-Sperre in der ersten Saison", "Roster lock in the first season"), [["false", tx("Aus", "Off")], ["true", tx("An: keine Wechsel vor dem ersten Split", "On: no transfers before the first split")]]) +
      select("titlesLock", tx("Titel für deine Spieler", "Titles for your players"), [["false", tx("Frei wählbar", "Free to choose")], ["true", tx("Nur verdiente (empfohlen für Road to Pro)", "Only earned ones (recommended for Road to Pro)")]]) +
      select("matchLength", tx("Spiellänge", "Match length"), [3, 4, 5, 10].map((n) => [n, `${n} ${tx("Minuten", "minutes")}`])) +
      select("humanBots", tx("Schwächere Bots", "Weaker bots"), [["true", tx("Spielen wie Menschen ihres Rangs", "Play like people of their rank")], ["false", tx("Wie bisher (Pausen)", "As before (pauses)")]]) +
      select("rlBots", tx("Rocket Leagues eigene Bots", "Rocket League's own bots"), [["off", tx("Nicht verwenden", "Don't use")], ["gold", tx("Für Gegner unter Gold", "For opponents below Gold")], ["platinum", tx("Für Gegner unter Platin", "For opponents below Platinum")], ["diamond", tx("Für Gegner unter Diamant", "For opponents below Diamond")]], tx("Beginner bis All-Star, je nach Rang. Sie fahren die Autos des Spiels.", "Beginner to All-Star by rank. They drive the game's own cars.")) +
      `</div></div></div>`
    );
  }

  const hook = (kind, id, fn) => {
    try {
      ctx.hooks[kind](id, fn);
      return true;
    } catch (e) {
      ctx.log && ctx.log.warn && ctx.log.warn(`career setup: ${id} not found`);
      return false;
    }
  };
  {
    hook("around", "hub:preStartHtml", (next, ...args) => {
      if (rtp) {
        try {
          // a lower start, once; the save named for the road, not for the club the game starts from
          if (!rtpRated) {
            rtpRated = true;
            ctx.game.set("preRating", RTP_RATING);
          }
          if (get("preSaveNameAuto") !== false || !get("preSaveName") || get("preSaveName") === "SK Gaming") {
            const pName = String(get("preName") || "").trim();
            ctx.game.set("preSaveName", pName ? `${wayName()} · ${pName}` : wayName());
            ctx.game.set("preSaveNameAuto", false);
          }
        } catch (e) {
          /* the game's own values */
        }
      }
      let html = next(...args);
      if (typeof html !== "string") return html;
      loadRanks();
      try {
        if (rtp) {
          const m = /<div class="pre-form[^"]*">/.exec(html);
          if (m) html = html.slice(0, m.index + m[0].length) + rtpBanner() + html.slice(m.index + m[0].length);
          html = html.replace('class="pre pre-start-screen', 'class="pre rlc-rtp-start pre-start-screen');
        }
        const who = profileField();
        const form = who && /<div class="pre-form[^"]*">/.exec(html);
        if (form) html = html.slice(0, form.index + form[0].length) + who + html.slice(form.index + form[0].length);
        const block = settingsBlock();
        // in the form, over the start button, across both columns (the season calendar is the tournaments
        // plugin's, already in the form)
        const go = html.indexOf('data-action="pre-start"');
        const at = go > 0 ? html.lastIndexOf("<button", go) : -1;
        if (at > 0) return html.slice(0, at) + block + html.slice(at);
        const end = html.lastIndexOf("</div>");
        return end > 0 ? html.slice(0, end) + block + html.slice(end) : html + block;
      } catch (e) {
        return html;
      }
    });
  }

  hook("around", "hub:preModeHtml", (next, ...args) => {
    const html = next(...args);
    try {
      if (typeof html !== "string" || !html.includes("pm-tile")) return html;
      // a new career begins with the first question; back from the club it is the year again
      if (!["mode", "club", "start"].includes(drawn)) flow.reset();
      flow.load();
      return startPage((/<button[^>]*class="pre-back"[\s\S]*?<\/button>/.exec(html) || [""])[0]);
    } catch (e) {
      ctx.log.warn("career setup: the start page:", e);
      return html;
    }
  });
  hook("around", "hub:preClubHtml", (next, ...args) => {
    if (!rtp) return next(...args);
    try {
      pickStartClub();
    } catch (e) {
      /* the game's pick */
    }
    const html = next(...args);
    try {
      return typeof html === "string" ? rtpClubHtml(html) : html;
    } catch (e) {
      return html;
    }
  });
  hook("around", "hub:preRatingNote", (next, ...args) => {
    if (!rtp) return next(...args);
    return tx(`Road to Pro beginnt bei ${RTP_RATING}: ein Unbekannter, den noch kein Verein nimmt. Höher startest du näher an den Kadern, tiefer wird der Weg länger.`, `Road to Pro starts at ${RTP_RATING}: an unknown no club would take yet. Higher puts you closer to the rosters, lower makes the road longer.`);
  });

  // the way into the game's own career: Road to Pro or not (before the game's own click takes the mode)
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-action="pre-mode"]') : null;
      if (b) setRtp(b.hasAttribute("data-rlc-rtp"), b.getAttribute("data-rlc-rtp") === "creator");
    },
    true
  );

  // Live slider readout + select persistence between redraws
  document.addEventListener("input", (e) => {
    const el = e.target;
    const key = el && el.getAttribute && el.getAttribute("data-rlc-setup");
    if (key === "rtpHype") {
      sel.rtpHype = startOf(el.value);
      const now = document.querySelector('[data-rlc-mmr-out="rtpHype"]'), note = document.querySelector("[data-rlc-start-note]");
      if (now) now.textContent = startLabel(sel.rtpHype);
      if (note) note.textContent = startNote(sel.rtpHype);
      return;
    }
    if (!key || !key.startsWith("rtpMmr")) return;
    const v = Number(el.value);
    sel[key] = v;
    const mode = Number(el.getAttribute("data-rlc-mmr-mode")) || 2;
    const out = document.querySelector(`[data-rlc-mmr-out="${key}"]`);
    if (out) out.textContent = mmrLabel(v, mode);
  });
  document.addEventListener("change", (e) => {
    const el = e.target;
    const key = el && el.getAttribute && el.getAttribute("data-rlc-setup");
    if (!key) return;
    const v = el.value;
    if (key === "rtpHype") return void (sel.rtpHype = startOf(v));
    sel[key] =
      ["startMoney", "matchLength", "rtpAge", "rtpMmr1", "rtpMmr2", "rtpMmr3"].includes(key)
        ? Number(v)
        : key === "rosterLock" || key === "humanBots" || key === "creatorPath" || key === "titlesLock" || key === "roadToPro"
          ? v === "true"
          : v;
  });
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-action="pre-start"]') : null;
      if (!b) return;
      if (rtp) {
        try {
          const curName = String(get("preSaveName") || "").trim();
          const pName = String(get("preName") || "").trim();
          const clubObj = get("preClubNow");
          const clubName = typeof clubObj === "function" ? clubObj()?.name : "";
          if (!curName || get("preSaveNameAuto") !== false || (clubName && curName === clubName) || curName === "SK Gaming") {
            ctx.game.set("preSaveName", pName ? `${wayName()} · ${pName}` : wayName());
            ctx.game.set("preSaveNameAuto", false);
          }
        } catch {
          /* ignore */
        }
      }
      ctx.invoke("pending", { ...sel, ...(creator ? { rtpPacing: "fast", rtpHype: 0 } : {}), profile: profileNow(), carry: chosen }).catch(() => {});
      chosen = "";
      setTimeout(loadPeople, 4000);
    },
    true
  );

  // ------------------------------------------------------------------ no mode was asked for

  let was = ""; // the step drawn before ("" in a career)
  let left = false; // "New career" was pressed in a career
  let toldOld = false; // once per start
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-action="close-career"]') : null;
      if (b) left = b.getAttribute("data-to") === "new";
    },
    true
  );
  /** the game's own "new career" button, pressed: it opens the mode step and loads what the next ones need */
  function openModes() {
    const app = document.querySelector("#app");
    if (!app) return;
    const b = document.createElement("button");
    b.style.display = "none";
    b.setAttribute("data-action", "pre-new");
    app.append(b);
    b.click();
    b.remove();
  }
  async function tellOld() {
    const version = (typeof RLC !== "undefined" && RLC.gameVersion) || "?";
    const beta = /^0\.2\.0-beta\.(\d+)/.exec(version);
    if (toldOld || (version !== "?" && (!beta || Number(beta[1]) >= 38))) return; // never "too old" on a new one
    toldOld = true;
    const load = await ctx.ui.choice({
      kicker: "BoostHub",
      title: L("Dein RL Career Hub hat keine Moduswahl", "Your RL Career Hub has no modes to choose from"),
      text: ctx.t(
        L(
          "Version {version} ist zu alt: Sie kennt nur die Managerkarriere. Spielerkarriere, Road to Pro und RLCS History brauchen {min} oder neuer.\n\nInstalliere den neusten RL Career Hub und starte danach «Repair or update RLC BoostHub» im BoostHub-Ordner. Deine Karrieren bleiben.",
          "Version {version} is too old: it only knows the manager career. Player career, Road to Pro and RLCS History need {min} or newer.\n\nInstall the newest RL Career Hub, then run \"Repair or update RLC BoostHub\" in the BoostHub folder. Your careers stay."
        ),
        { version, min: "0.2.0-beta.38" }
      ),
      options: [
        { label: L("Neusten RL Career Hub laden", "Get the newest RL Career Hub"), hint: L("Öffnet die Download-Seite im Browser", "Opens the download page in your browser"), value: 1, first: true },
        { label: L("Als Manager weiter", "Go on as a manager"), value: 0 },
      ],
    });
    if (!load) return;
    const r = await ctx.invoke("hubPage").catch(() => null);
    if (!r || !r.ok) ctx.ui.toast((r && r.url) || L("Die Seite liess sich nicht öffnen.", "The page could not be opened."), "error");
  }
  function checkModes() {
    const S = get("S");
    if (!S) return;
    const career = !!S.career;
    const step = String(get("preStep") || "");
    const missed = modeMissed({ step, was, career, modes: !!S.playerCareerAvailable, left });
    was = career ? "" : step;
    drawn = was;
    if (!career) left = false;
    // after this draw: the game is still in the middle of its own button here
    if (missed === "mode") setTimeout(openModes, 0);
    else if (missed === "old") setTimeout(() => tellOld().catch((e) => ctx.log.warn("career setup: the old game's notice:", e)), 0);
  }

  // the step bar and the own-team button after every draw of the new-career screens
  {
    hook("after", "hub:render", () => {
      try {
        checkModes();
      } catch (e) {
        /* the game's own way */
      }
    });
    hook("after", "hub:render", () => {
      try {
        // the bar floats at the top of the window over every step (the steps' screens differ in their layout);
        // drawn again at every draw (the step it shows changes), gone outside the setup
        const old = document.querySelector(".rlc-setup-steps");
        if (old) old.remove();
        const S = get("S");
        const inSetup = !(S && S.career) && stepNow() >= 0;
        // a career open, or the career menu: Road to Pro is over (picked again on the mode step)
        if (rtp && ((S && S.career) || ["career", "load"].includes(get("preStep")))) setRtp(false);
        if (!inSetup) return;
        const bar = stepBar();
        if (bar) document.body.append(bar);
        const pre = document.querySelector(".pre");
        if (get("preStep") === "club" && !rtp && pre && !document.querySelector(".rlc-setup-own")) {
          const left = document.querySelector(".pick-left") || pre;
          left.append(ownTeamButton());
        }
        if (get("preStep") === "start") loadRanks();
      } catch (e) {
        /* the game's screen as it is */
      }
    });
  }

  return {};
};

module.exports.modeMissed = modeMissed;
module.exports.regionStep = regionStep;
module.exports.weakestClub = weakestClub;
