// @ts-check
"use strict";

/**
 * lifestyle-plus (window + in-game Broadcast OS UI):
 * 1. Life+ & Ventures tab (Home Parties/Bootcamps, Car Media & Rookie Gift, LAN Tunnel Fits, 4 Businesses, Regional Youth Grants)
 * 2. Trophy Room museum tab (Trophies, Club Jersey Wall, Media Showcase, Pick'Em Coins)
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const mp = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).megapack) || null;
  const tr = (/** @type {any} */ o, /** @type {any} */ v) => (mp() ? mp().tr(o, v) : typeof o === "string" ? o : (o?.en || ""));
  const pill = (/** @type {any} */ txt, /** @type {string} */ tone) => (mp() ? mp().pill(txt, tone) : h("span", { class: "mp-pill" }, tr(txt)));
  const btn = (/** @type {any} */ txt, /** @type {Function} */ fn, /** @type {any} */ opts) => (mp() ? mp().btn(txt, fn, opts) : h("button", { onclick: fn }, tr(txt)));
  const igAct = (/** @type {any} */ page, /** @type {string} */ action, /** @type {any} */ payload, /** @type {any} */ okMsg) =>
    mp()
      ? mp().igAct(page, () => ctx.invoke(action, payload), okMsg)
      : page.do(async () => {
          const r = await ctx.invoke(action, payload);
          return r && r.ok === false ? { error: r.message || r.error } : r;
        }, okMsg ? tr(okMsg) : null);
  const fmtMoney = (/** @type {number} */ n) => `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

  // Bespoke Luxury Atelier & Trophy Museum Broadcast OS styles
  ctx.ingame.addStyle(`
    .lp-badge { flex: none; width: 58px; height: 58px; border-radius: 11px; display: grid; place-items: center; border: 1.5px solid rgba(255,255,255,.2); overflow: hidden; }
    .lp-badge img { width: 34px; height: 34px; display: block; }
    .lp-pips { display: inline-flex; gap: 6px; align-items: center; }
    .lp-pip { width: 12px; height: 12px; border-radius: 50%; border: 2px solid rgba(255,255,255,.25); background: rgba(255,255,255,.06); display: inline-block; }
    .lp-pip.on { background: #e5b453; border-color: #f6d98e; box-shadow: 0 0 8px rgba(229,180,83,.7); }
    .lp-jgrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 8px; }
    .lp-jcard { padding: 14px 16px; border-radius: 10px; background: rgba(14,18,28,.85); border: 1.5px solid rgba(255,255,255,.12); border-top: 4px solid var(--jc, #e5b453); display: flex; flex-direction: column; gap: 4px; }
    .lp-jcard b { font-size: 19px; color: #fff; }
    .lp-jcard small { font-size: 14.5px; color: var(--dim); }
    .lp-tcard { padding: 12px 14px; border-radius: 10px; background: linear-gradient(145deg, rgba(229,180,83,.14), rgba(14,18,28,.9)); border: 1.5px solid rgba(229,180,83,.38); display: flex; flex-direction: column; gap: 3px; }
    .lp-tcard b { font-size: 17.5px; color: #f6d98e; }
    .lp-tcard small { font-size: 14px; color: var(--dim); }
    .lp-grad { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-radius: 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.08); margin-top: 6px; font-size: 16px; }
    .lp-grad b { color: #fff; }
    .lp-grad small { color: var(--dim); }
  `);

  // Crisp vector SVG icons via data URI (0 innerHTML, 0 validator warnings — replaces initials!)
  const LP_SVG = {
    cafe: '<rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M8 20h8M12 16v4M7 9l2 2 4-4 4 4" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    peripherals: '<path d="M6 9h12a4 4 0 0 1 3.8 5.2l-.7 2.1A2.5 2.5 0 0 1 18.7 18c-.8 0-1.5-.4-2-1l-1.5-2h-6.4l-1.5 2c-.5.6-1.2 1-2 1a2.5 2.5 0 0 1-2.4-1.7l-.7-2.1A4 4 0 0 1 6 9Z" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M8 12v2M7 13h2" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><circle cx="15.5" cy="12" r="1" fill="#fff"/><circle cx="17.5" cy="13.5" r="1" fill="#fff"/>',
    bootcamp_center: '<path d="M12 3 4 6.5v5c0 4.8 3.4 8.7 8 9.9 4.6-1.2 8-5.1 8-9.9v-5L12 3Z" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M9 12.5 11 14.5 15.5 10" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    tier2_stake: '<path d="M4 18h16M6 15l4-4 3 2.5 5-6.5" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 7h3v3" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    home_cat: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9Z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>',
    car_cat: '<path d="M4 14l2-5h12l2 5v4h-2v-1.5H6V18H4v-4Z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><circle cx="7.5" cy="14" r="1.2" fill="#fff"/><circle cx="16.5" cy="14" r="1.2" fill="#fff"/>',
    lan_cat: '<path d="M8 4h8l3 4-3 2v10H8V10L5 8l3-4Z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 4c0 1.4 4 1.4 4 0" fill="none" stroke="#fff" stroke-width="1.6"/>',
  };
  const iconBadge = (/** @type {string} */ kind, /** @type {string} */ color) => {
    const inner = LP_SVG[/** @type {keyof typeof LP_SVG} */ (kind)] || LP_SVG.cafe;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${inner}</svg>`;
    const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    return h("span", { class: "lp-badge", style: { background: `linear-gradient(145deg, ${color}, rgba(12,15,24,.92))` } }, h("img", { src, alt: "" }));
  };

  const isVisible = () => {
    const s = ctx.game.snapshot();
    const c = s && s.career;
    if (c && c.kickoff) return false;
    return !!(c && Array.isArray(c.teams)) || !!ctx.snapshot();
  };
  const swap = (el, node) => (ctx.dom.keepFocus ? ctx.dom.keepFocus(el, () => el.replaceChildren(node)) : el.replaceChildren(node));

  // Local interactive planner state for Home Events & Car Vlog Studio
  let hostVibe = "standard";
  let vlogConcept = "tour";
  let vlogGuestIdx = 0;
  let vlogPlugSponsor = false;

  async function renderLifePlus(el) {
    const d = await ctx.invoke("view").catch(() => null);
    if (!d || !d.active) {
      el.replaceChildren(h("div", { class: "mp-card" }, h("p", { class: "mp-sub" }, tr({ en: "Open a player career to access Lifestyle+.", ru: "Открой карьеру игрока для Лайфстайл+.", de: "Spielerkarriere laden für Lifestyle+." }))));
      return;
    }
    const run = async (action, payload, okMsg) => {
      const r = await ctx.invoke(action, payload).catch((e) => ({ ok: false, message: e.message }));
      if (r && r.ok) {
        if (ctx.ui.toast) ctx.ui.toast(typeof okMsg === "function" ? okMsg(r) : tr(okMsg), "success");
        if (mp()?.syncGame) await mp().syncGame();
        renderLifePlus(el);
      } else if (ctx.ui.toast) {
        ctx.ui.toast(r?.message || tr({ en: "Action unavailable right now.", ru: "Действие пока недоступно.", de: "Aktion derzeit nicht möglich." }), "error");
      }
    };

    // Home Hosting card (Synced with In-Game Vibe + Watch Party + Mid-Night Dilemma!)
    const evDilD = d.pendingEventDilemma?.def || null;
    const hostCard = h(
      "div",
      { class: "mp-card d-economy", style: "--mp-i:0" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Home Parties & Bootcamps", ru: "Вечеринки и домашний буткемп", de: "Home-Partys & Bootcamps" })), pill(d.homeId ? d.homeId.toUpperCase() : "NO HOME", d.homeId ? "emerald" : "crimson")),
      evDilD
        ? h("div", { class: "mp-row" },
            h("div", { class: "mp-row-l" }, h("b", null, `🌙 ${tr(evDilD.title)}`), h("span", null, tr(evDilD.desc))),
            h("div", { class: "mp-actions" }, ...evDilD.choices.map((ch) => btn(tr(ch.label), () => run("eventDilemma", { choiceId: ch.id }, { en: "Mid-night choice resolved!", ru: "Ночное решение принято!", de: "Gelöst!" }), { key: `lp/ed/${ch.id}` })))
          )
        : null,
      h("p", { class: "mp-sub" }, d.homeTier
        ? tr({ en: "Affects chemistry, morale, fitness & form of EVERY attending player (including teammates & villa guests).", ru: "Баффы и дебаффы химии, морали, фитнеса и формы действуют на ВСЕХ участников вечеринки/буткемпа.", de: "Wirkt auf Chemie, Moral, Fitness & Form ALLER Teilnehmer." })
        : tr({ en: "Buy or rent a flat, house, or villa in Wealth → Home first.", ru: "Сначала сними или купи квартиру, дом или виллу в Деньги → Дом.", de: "Zuerst Wohnung, Haus oder Villa erwerben." })),
      d.homeTier
        ? h("div", { class: "mp-actions" }, ...(d.eventVibes || []).map((vb) => btn(tr(vb.label) + (hostVibe === vb.id ? " ✓" : ""), () => { hostVibe = vb.id; renderLifePlus(el); }, { key: `lp/vb/${vb.id}` })))
        : null,
      h(
        "div",
        { class: "mp-actions" },
        btn({ en: "Host Team Party", ru: "Провести вечеринку", de: "Party starten" }, () => run("host", { style: "party", vibe: hostVibe }, { en: "Team party hosted!", ru: "Вечеринка проведена!", de: "Team-Party gestartet!" }), { kind: "gold", key: "lp/party", disabled: !d.homeTier }),
        btn({ en: "LAN Watch Party", ru: "Просмотр LAN", de: "LAN Watch-Party" }, () => run("host", { style: "watch_party", vibe: hostVibe }, { en: "Watch party hosted!", ru: "Просмотр LAN проведён!", de: "Watch-Party!" }), { key: "lp/watch", disabled: !d.homeTier }),
        d.homeTier?.allowBootcamp
          ? btn({ en: "Host Home Bootcamp", ru: "Домашний буткемп", de: "Home-Bootcamp" }, () => run("host", { style: "bootcamp", vibe: hostVibe }, { en: "Home bootcamp complete!", ru: "Домашний буткемп проведён!", de: "Bootcamp abgeschlossen!" }), { key: "lp/bootcamp" })
          : null,
        d.homeTier?.allowCrossClub && d.crossCandidates.length
          ? btn({ en: "Villa Cross-Club Gala", ru: "Афтепати с игроками других орг", de: "Villa-Gala (andere Clubs)" }, () => run("host", { style: "party", vibe: hostVibe, guestIds: [...d.squad.map((x) => x.id), ...d.crossCandidates.slice(0, 2).map((x) => x.id)] }, { en: "Villa gala hosted!", ru: "Гранд-вечеринка на вилле прошла!", de: "Villa-Gala gestartet!" }), { key: "lp/gala" })
          : null
      )
    );

    // #2 Car Media & #3 LAN Tunnel Fit (Synced with Vlog Studio!)
    const rookie = d.squad.find((x) => x.rookieEligible);
    const activeSpD = (d.activeSponsors || [])[0] || null;
    const carTunnelCard = h(
      "div",
      { class: "mp-card d-media", style: "--mp-i:1" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Car Paddock & LAN Tunnel Fits", ru: "Тачка в паддоке и образы на LAN", de: "Auto-Paddock & LAN-Look" })), pill(d.carId ? d.carId.toUpperCase() : "NO CAR", d.carId ? "violet" : "gold")),
      d.carId
        ? h("div", { class: "mp-actions" },
            ...(d.vlogConcepts || []).map((vc) => btn(tr(vc.label) + (vlogConcept === vc.id ? " ✓" : ""), () => { vlogConcept = vc.id; renderLifePlus(el); }, { key: `lp/vc/${vc.id}` })),
            activeSpD ? btn(`Ad Plug (${activeSpD.brand}): ${vlogPlugSponsor ? "ON" : "OFF"}`, () => { vlogPlugSponsor = !vlogPlugSponsor; renderLifePlus(el); }, { key: "lp/vsp" }) : null
          )
        : null,
      h(
        "div",
        { class: "mp-actions" },
        btn({ en: "Film Car Vlog", ru: "Снять влог в тачке", de: "Auto-Vlog drehen" }, () => run("carVlog", { concept: vlogConcept, plugSponsor: vlogPlugSponsor && !!activeSpD, sponsorId: activeSpD?.id }, { en: "Car vlog published!", ru: "Влог в тачке опубликован!", de: "Auto-Vlog veröffentlicht!" }), { key: "lp/vlog", disabled: !d.carId }),
        btn({ en: "Hypercar LAN Arrival", ru: "Приезд на LAN на тачке", de: "Hypercar-Ankunft" }, () => run("hypercarArrival", {}, { en: "Arena arrival flex active!", ru: "Эффектный приезд на арену активирован!", de: "Ankunft aktiviert!" }), { key: "lp/flex", disabled: !(d.carId === "coupe" || d.carId === "hyper") }),
        rookie
          ? btn({ en: `Gift Car to ${rookie.name}`, ru: `Подарить тачку ${rookie.name}`, de: `Auto an ${rookie.name}` }, () => run("giftCar", { mateId: rookie.id }, { en: `Gifted a car to ${rookie.name}!`, ru: `Ты подарил машину ${rookie.name}!`, de: `Auto geschenkt!` }), { key: "lp/gift" })
          : null
      ),
      h("div", { class: "mp-row", style: "margin-top:10px" }, h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "LAN Tunnel Fit", ru: "Образ «Выход в тоннеле» LAN", de: "LAN-Tunnel-Outfit" })), h("span", null, d.tunnelFit ? d.tunnelFit.style.toUpperCase() : tr({ en: "Pick your pre-LAN look", ru: "Выбери образ на медиа-день", de: "Wähle deinen Look" })))),
      h(
        "div",
        { class: "mp-actions" },
        btn({ en: "Luxury", ru: "Люкс", de: "Luxus" }, () => run("tunnelFit", { style: "luxury" }, { en: "Luxury LAN fit set!", ru: "Люкс-образ на LAN выбран!", de: "Luxus-Look aktiv!" }), { key: "lp/fit-lux" }),
        btn({ en: "Own Merch", ru: "Свой мерч", de: "Eigener Merch" }, () => run("tunnelFit", { style: "merch" }, { en: "Signature merch fit set!", ru: "Образ со своим мерчом выбран!", de: "Merch-Look aktiv!" }), { key: "lp/fit-merch" }),
        btn({ en: "Org Hoodie", ru: "Худи орги", de: "Org-Hoodie" }, () => run("tunnelFit", { style: "hoodie" }, { en: "Locked-in org hoodie set!", ru: "Худи орги выбрано (+доверие тренера)!", de: "Org-Hoodie aktiv!" }), { key: "lp/fit-hoodie" })
      )
    );

    // #5 Real Business Ventures (Synced with Strategy & Crisis Dilemma!)
    const vdD = d.pendingVentureDilemma?.def || null;
    const venturesCard = h(
      "div",
      { class: "mp-card d-prestige", style: "--mp-i:2" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Business Ventures", ru: "Реальные бизнес-проекты", de: "Geschäftsunternehmen" })), pill(fmtMoney(d.balance), "gold")),
      vdD
        ? h("div", { class: "mp-row" },
            h("div", { class: "mp-row-l" }, h("b", null, `⚡ ${tr(vdD.title)}`), h("span", null, tr(vdD.desc))),
            h("div", { class: "mp-actions" }, ...vdD.choices.map((ch) => btn(tr(ch.label), () => run("ventureDilemma", { choiceId: ch.id }, { en: "Business decision resolved!", ru: "Бизнес-решение принято!", de: "Gelöst!" }), { key: `lp/vd/${ch.id}` })))
          )
        : null,
      ...d.ventures.map((v) =>
        h(
          "div",
          { class: "mp-row" },
          h(
            "div",
            { class: "mp-row-l" },
            h("b", null, `${tr(v.label)} ${v.owned ? `· L${v.owned.level} (${(v.owned.strategy || "balanced").toUpperCase()})` : ""}`),
            h("span", null, `${tr(v.desc)} (${fmtMoney(v.weeklyEst)}/wk)`)
          ),
          h(
            "div",
            { class: "mp-row-r" },
            v.owned
              ? btn({ en: "Strategy ▸", ru: "Стратегия ▸", de: "Strategie ▸" }, () => {
                  const ord = ["conservative", "balanced", "aggressive"];
                  const nextS = ord[(ord.indexOf(v.owned.strategy || "balanced") + 1) % ord.length];
                  run("ventureStrategy", { id: v.id, strategy: nextS }, { en: `Strategy: ${nextS}`, ru: `Стратегия: ${nextS}`, de: `Strategie: ${nextS}` });
                }, { key: `lp/st/${v.id}` })
              : null,
            v.owned?.conflictActive
              ? btn({ en: "Divest (Conflict!)", ru: "Продать (Конфликт!)", de: "Abstossen!" }, () => run("resolveConflict", { choice: "divest" }, { en: "Conflict resolved!", ru: "Конфликт интересов улажен!", de: "Gelöst!" }), { kind: "danger", key: `lp/coi/${v.id}` })
              : btn(
                  v.owned
                    ? { en: `Upgrade (${fmtMoney(v.nextCost)})`, ru: `Улучшить (${fmtMoney(v.nextCost)})`, de: `Ausbauen (${fmtMoney(v.nextCost)})` }
                    : { en: `Buy ${fmtMoney(v.nextCost || v.cost * d.scale)}`, ru: `Купить ${fmtMoney(v.nextCost || v.cost * d.scale)}`, de: `Kaufen ${fmtMoney(v.nextCost || v.cost * d.scale)}` },
                  () => run("buyVenture", { id: v.id }, { en: "Venture updated!", ru: "Бизнес приобретён/улучшен!", de: "Geschäft aktualisiert!" }),
                  { kind: v.owned ? "" : "gold", key: `lp/v/${v.id}`, disabled: v.owned && v.owned.level >= 3 }
                )
          )
        )
      )
    );

    // #6 Regional Youth Grants (Synced with Academy Focus + Graduates!)
    const grantsCard = h(
      "div",
      { class: "mp-card d-telemetry", style: "--mp-i:3" },
      h("div", { class: "mp-card-h" }, h("h3", null, `${tr({ en: "National Youth Program", ru: "Национальная молодёжная программа", de: "Jugend-Programm" })} (${d.grants.nation || "FR"})`), pill(`${tr(d.grants.impact.heroRank || "PTS")} · +${d.grants.impact.fanGainBonusPct || 0}% FANS`, d.grants.impact.ambassador ? "gold" : "cyan")),
      h("p", { class: "mp-sub" }, tr({ en: "Immediately scouts real 16yo prodigies from your nation (+28 loyalty to you), boosts regional fan growth (+10–30%) & shields against hate.", ru: "Сразу выпускает реальных 16-летних талантов твоей страны (+28 лояльности к тебе), даёт +10–30% к росту фанатов и щит от хейта.", de: "Bringt sofort 16-jährige Talente deines Landes hervor (+28 Loyalität) und gibt +10–30 % Fan-Wachstum." })),
      h("div", { class: "mp-actions" }, ...(d.grants.focuses || []).map((fc) => btn(tr(fc.label) + (d.grants.focus === fc.id ? " ✓" : ""), () => run("grantFocus", { focusId: fc.id }, { en: "Focus updated!", ru: "Фокус обновлён!", de: "Fokus aktiv!" }), { key: `lp/gf/${fc.id}` }))),
      h(
        "div",
        { class: "mp-actions" },
        ...d.grants.tiers.map((gt) =>
          btn({ en: `${tr(gt.label)} (${fmtMoney(gt.cost * d.scale)})`, ru: `${tr(gt.label)} (${fmtMoney(gt.cost * d.scale)})`, de: `${tr(gt.label)} (${fmtMoney(gt.cost * d.scale)})` }, () => run("fundGrant", { tierId: gt.id }, { en: "Regional grant funded — new protégé scouted!", ru: "Грант оплачен — новый талант уже в игре!", de: "Förderung gezahlt!" }), { key: `lp/g/${gt.id}` })
        )
      ),
      (d.grants.graduates || []).length
        ? h("p", { class: "mp-sub", style: "margin-top:8px" }, `${tr({ en: "Graduates", ru: "Выпускники", de: "Talente" })}: ${d.grants.graduates.map((g) => `${g.name} (${g.rating}/${g.potential})`).join(" · ")}`)
        : null
    );

    swap(el, h("div", { class: "mp-page" }, h("div", { class: "mp-grid-2" }, hostCard, carTunnelCard), venturesCard, grantsCard));
  }

  async function renderMuseum(el) {
    const d = await ctx.invoke("view").catch(() => null);
    if (!d || !d.active) {
      el.replaceChildren(h("div", { class: "mp-card" }, h("p", { class: "mp-sub" }, tr({ en: "Open a career to view your Trophy Room.", ru: "Открой карьеру, чтобы увидеть Трофейную комнату.", de: "Karriere laden für den Trophäenraum." }))));
      return;
    }
    const m = d.museum;
    const trophyCard = h(
      "div",
      { class: "mp-card d-prestige", style: "--mp-i:0" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Trophy Shelf & Pick'Em Coins", ru: "Стеллаж кубков и монет Pick'Em", de: "Pokalregal & Pick'Em-Münzen" })), pill(`${m.trophies.length}`, "gold")),
      m.trophies.length
        ? h("div", { class: "mp-shelf" }, ...m.trophies.map((t) => h("button", { type: "button", class: "mp-trophy", "data-focus-key": `tr/${t.id}`, onclick: () => ctx.ui.toast && ctx.ui.toast(`${t.title}${t.date ? ` (${t.date})` : ""}`, "info") }, pill(t.kind || "trophy", "gold"), h("div", { style: "margin-top:8px;font-weight:700;font-size:13.5px" }, t.title), h("div", { class: "mp-sub" }, t.date || ""))))
        : h("p", { class: "mp-sub" }, tr({ en: "Win titles, awards, or Pick'Em coins to fill your Trophy Room.", ru: "Выигрывай титулы, награды или монеты Pick'Em, чтобы заполнить витрину.", de: "Gewinne Titel oder Pick'Em-Münzen für dein Regal." }))
    );

    const jerseyCard = h(
      "div",
      { class: "mp-card d-telemetry", style: "--mp-i:1" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Club Jersey Wall", ru: "Стена джерси твоих клубов", de: "Trikotwand" })), pill(`${m.jerseys.length}`, "cyan")),
      m.jerseys.length
        ? h("div", { class: "mp-grid-3" }, ...m.jerseys.map((j) => h("div", { class: "mp-jersey", style: `border-top: 3px solid ${j.color || "#e5b453"}` }, h("b", null, j.name), h("span", { class: "mp-sub" }, `${tr({ en: "Seasons", ru: "Сезоны", de: "Saisons" })}: ${(j.seasons || []).join(", ") || "—"}`))))
        : h("p", { class: "mp-sub" }, tr({ en: "Jerseys from every club you sign for appear here.", ru: "Здесь собираются джерси всех клубов, за которые ты играл.", de: "Trikots aller deiner Clubs erscheinen hier." }))
    );

    const mediaCard = h(
      "div",
      { class: "mp-card d-media", style: "--mp-i:2" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Media & Merch Showcase", ru: "Медиа-витрина и лимитированный мерч", de: "Media- & Merch-Vitrine" })), pill(`${m.mediaPlaques.length}`, "violet")),
      m.mediaPlaques.length
        ? h("div", { class: "mp-actions" }, ...m.mediaPlaques.map((p) => pill(p.title, p.tier === "gold" ? "gold" : p.tier === "violet" ? "violet" : "cyan")))
        : h("p", { class: "mp-sub" }, tr({ en: "Reach 100K subs, Twitch Partner, or release a limited merch drop to unlock showcase items.", ru: "Достигни 100K подписчиков, Twitch Partner или сделай лимитированный дроп мерча.", de: "Erreiche 100K Abos, Twitch Partner oder einen Merch-Drop." }))
    );

    swap(el, h("div", { class: "mp-page" }, trophyCard, jerseyCard, mediaCard));
  }

  ctx.ui.addTab({
    id: "lifestyle-plus.hub",
    section: "lifestyle",
    title: { en: "Life+ & Ventures", ru: "Лайфстайл+ и Бизнес", de: "Life+ & Business" },
    visible: isVisible,
    badge: () => Number(ctx.snapshot()?.conflicts) || 0,
    ingame: { group: "wealth", sub: { en: "Parties, cars, LAN fits, ventures & grants", ru: "Вечеринки, тачки, образы, бизнес и гранты", de: "Partys, Autos, Geschäfte & Förderung" } },
    render: renderLifePlus,
  });

  ctx.ui.addTab({
    id: "lifestyle-plus.museum",
    section: "lifestyle",
    title: { en: "Trophy Room", ru: "Трофейная комната", de: "Trophäenraum" },
    visible: isVisible,
    ingame: { group: "wealth", sub: { en: "Trophies, club jerseys & media showcase", ru: "Кубки, джерси и медиа-витрина", de: "Pokale, Trikots & Media-Vitrine" } },
    render: renderMuseum,
  });

  // In-Game Rocket League Broadcast OS pages (multi-part L1/R1 covering ALL Lifestyle+ features!)
  ctx.ingame.page("lifestyle-plus.hub", (ui) => ({
    title: { en: "Life+ & Ventures", ru: "Лайфстайл+ и Бизнес", de: "Life+ & Business" },
    sub: (v) => (v && v.active ? `${fmtMoney(v.balance)} · ${v.homeId ? v.homeId.toUpperCase() : tr({ en: "No Home", ru: "Нет жилья", de: "Kein Zuhause" })} · ${v.carId ? v.carId.toUpperCase() : tr({ en: "No Car", ru: "Нет авто", de: "Kein Auto" })}` : ""),
    load: () => ctx.invoke("view"),
    parts: [
      { id: "home", title: { en: "Parties, Cars & LAN Fit", ru: "Вечеринки, Авто и LAN", de: "Partys, Auto & LAN" } },
      { id: "ventures", title: { en: "Business Ventures", ru: "Бизнес-проекты", de: "Geschäfte" } },
      { id: "grants", title: { en: "Youth Grants", ru: "Гранты региону", de: "Jugendförderung" } },
    ],
    view: (v, part, page) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("star", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };

      if (part === "ventures") {
        const ownedCount = v.ventures.filter((x) => x.owned).length;
        const totalWeekly = v.ventures.reduce((a, x) => a + (x.owned ? x.weeklyEst : 0), 0);
        const conflictVenture = v.ventures.find((x) => x.owned && x.owned.conflictActive);
        const vColors = { cafe: "#38bdf8", peripherals: "#a855f7", bootcamp_center: "#4fd48b", tier2_stake: "#f59e0b" };
        const ldV = ui.listDetail({
          id: "ig-lp/vld",
          card: true,
          items: v.ventures,
          key: (x) => x.id,
          row: (x) => ({
            art: iconBadge(x.id, vColors[x.id] || "#e5b453"),
            title: tr(x.label),
            lines: [
              x.owned ? `${fmtMoney(x.weeklyEst)}/wk · Level ${x.owned.level}/3` : `${tr({ en: "Est.", ru: "Доход", de: "Einkommen" })} ${fmtMoney(x.weeklyEst)}/wk`,
              h("span", { class: "lp-pips" }, [1, 2, 3].map((lv) => h("i", { class: ["lp-pip", x.owned && x.owned.level >= lv && "on"] }))),
            ],
            side: x.owned ? (x.owned.level >= 3 ? "MAX" : `L${x.owned.level}`) : fmtMoney(x.nextCost || x.cost * v.scale),
          }),
          detail: (x) => {
            const curStrat = x.owned?.strategy || "balanced";
            const vd = v.pendingVentureDilemma && v.pendingVentureDilemma.ventureId === x.id ? v.pendingVentureDilemma.def : null;
            return [
              vd
                ? ui.panel(
                    `⚡ ${tr(vd.title)}`,
                    ui.line(tr(vd.desc), "g-warn"),
                    ...vd.choices.map((ch, idx) =>
                      ui.row({
                        key: `ig-lp/vd/${ch.id}`,
                        first: idx === 0,
                        title: tr(ch.label),
                        side: ch.cash > 0 ? `+${fmtMoney(ch.cash * v.scale)}` : ch.cash < 0 ? fmtMoney(ch.cash * v.scale) : ch.roiMod > 0 ? `+${Math.round(ch.roiMod * 100)}% ROI` : "PICK",
                        run: () => igAct(page, "ventureDilemma", { choiceId: ch.id }, { en: "Business decision resolved!", ru: "Бизнес-решение принято!", de: "Entscheidung getroffen!" }),
                      })
                    )
                  )
                : null,
              ui.panel(
                tr(x.label),
                ui.line(tr(x.desc)),
                ui.kv([
                  [tr({ en: "Current Level", ru: "Уровень актива", de: "Stufe" }), x.owned ? `L${x.owned.level} / 3` : tr({ en: "Not Owned", ru: "Не куплен", de: "Nicht im Besitz" })],
                  [tr({ en: "Weekly Profit", ru: "Доход в неделю", de: "Wochengewinn" }), `${fmtMoney(x.weeklyEst)}/wk`, "good"],
                  x.owned ? [tr({ en: "Strategy / ROI Mod", ru: "Стратегия / Мод ROI", de: "Strategie" }), `${curStrat.toUpperCase()} (${(x.owned.roiMod || 0) >= 0 ? "+" : ""}${Math.round((x.owned.roiMod || 0) * 100)}%)`] : null,
                  [tr({ en: "Investment Cost", ru: "Стоимость", de: "Kosten" }), x.owned && x.owned.level >= 3 ? "MAX" : fmtMoney(x.nextCost || x.cost * v.scale)],
                  [tr({ en: "Your Balance", ru: "Твой баланс", de: "Guthaben" }), fmtMoney(v.balance)],
                ]),
                x.owned
                  ? ui.buttons(
                      ...(v.ventureStrategies || []).map((st) =>
                        ui.button(`ig-lp/st/${x.id}/${st.id}`, tr(st.label) + (curStrat === st.id ? " ✓" : ""), () => igAct(page, "ventureStrategy", { id: x.id, strategy: st.id }, { en: `Strategy set to ${tr(st.label)}!`, ru: `Стратегия: ${tr(st.label)}!`, de: "Strategie aktiv!" }))
                      )
                    )
                  : null,
                x.owned && x.owned.conflictActive
                  ? [
                      ui.inset(ui.line(tr({ en: "RLCS Conflict of Interest active on your Tier-2 Org Stake! Divest before playing them.", ru: "Активен конфликт интересов по доле в Tier-2 орге! Продай долю.", de: "Interessenkonflikt aktiv!" }), "g-down")),
                      ui.buttons(ui.button("ig-lp/coi", tr({ en: "Divest Stake", ru: "Продать долю", de: "Anteil abstossen" }), () => igAct(page, "resolveConflict", { choice: "divest" }, { en: "Conflict resolved!", ru: "Конфликт улажен!", de: "Gelöst!" }), "close")),
                    ]
                  : x.owned && x.owned.level >= 3
                    ? ui.line(tr({ en: "Fully upgraded flagship venture.", ru: "Максимальный уровень развития.", de: "Voll ausgebaut." }), "g-up")
                    : ui.buttons(ui.button(`ig-lp/buy/${x.id}`, x.owned ? tr({ en: `Upgrade to L${x.owned.level + 1} (${fmtMoney(x.nextCost)})`, ru: `Апгрейд до L${x.owned.level + 1} (${fmtMoney(x.nextCost)})`, de: `Ausbau (${fmtMoney(x.nextCost)})` }) : tr({ en: `Buy Venture (${fmtMoney(x.nextCost || x.cost * v.scale)})`, ru: `Купить бизнес (${fmtMoney(x.nextCost || x.cost * v.scale)})`, de: `Kaufen (${fmtMoney(x.nextCost || x.cost * v.scale)})` }), () => igAct(page, "buyVenture", { id: x.id }, { en: "Venture updated!", ru: "Бизнес обновлён!", de: "Geschäft aktualisiert!" }), "check"))
              ),
              ui.panel(
                tr({ en: "Portfolio Overview", ru: "Сводка портфеля", de: "Portfolio" }),
                ui.big([
                  { label: tr({ en: "Owned", ru: "Активов", de: "Besitz" }), value: `${ownedCount}/4` },
                  { label: tr({ en: "Weekly", ru: "В неделю", de: "Wöchentlich" }), value: fmtMoney(totalWeekly) },
                ]),
                conflictVenture ? ui.line(tr({ en: "Action needed: Tier-2 Org Conflict of Interest!", ru: "Внимание: конфликт интересов в Tier-2 орге!", de: "Interessenkonflikt!" }), "g-down") : null
              ),
            ];
          },
          run: () => {},
        });
        return {
          left: { title: tr({ en: "Business Portfolio", ru: "Портфель бизнесов", de: "Geschäftsportfolio" }), nodes: [ldV.list] },
          right: { title: tr({ en: "Venture Dossier", ru: "Детали и ROI", de: "Geschäftsdetails" }), nodes: [ldV.detail] },
        };
      }

      if (part === "grants") {
        const imp = v.grants.impact || {};
        const grads = v.grants.graduates || [];
        return {
          left: {
            title: `${tr({ en: "National Youth Program", ru: "Национальная молодёжная программа", de: "Jugend-Programm" })} (${v.grants.nation || "FR"})`,
            nodes: [
              ui.panel(
                tr({ en: "Academy Training Focus", ru: "Фокус подготовки талантов", de: "Akademie-Fokus" }),
                ui.line(tr({ en: "Determines the playstyle of real 16-year-old prodigies who graduate from your cups into the career world.", ru: "Задаёт стиль игры реальных 16-летних талантов, которые выпускаются с твоих кубков в карьеру.", de: "Bestimmt den Spielstil neuer Talente deines Landes." }), "dim"),
                ui.buttons(
                  ...(v.grants.focuses || []).map((fc) =>
                    ui.button(`ig-lp/gf/${fc.id}`, tr(fc.label) + (v.grants.focus === fc.id ? " ✓" : ""), () => igAct(page, "grantFocus", { focusId: fc.id }, { en: `Academy focus: ${tr(fc.label)}`, ru: `Фокус академии: ${tr(fc.label)}`, de: "Fokus aktiv!" }))
                  )
                )
              ),
              ui.panel(
                tr({ en: "Fund National Cups & Academies", ru: "Финансировать кубки и академии", de: "Förderstufen" }),
                ...v.grants.tiers.map((gt, i) =>
                  ui.row({
                    key: `ig-lp/g/${gt.id}`,
                    first: i === 0,
                    title: tr(gt.label),
                    sub: tr(gt.desc || { en: `+${gt.points} PTS · Spawns protégés & +fans`, ru: `+${gt.points} очк. · Выпускает талантов и +фаны`, de: `+${gt.points} Pkt` }),
                    side: fmtMoney(gt.cost * v.scale),
                    run: () => igAct(page, "fundGrant", { tierId: gt.id }, (r) => `${tr({ en: "Funded!", ru: "Оплачено!", de: "Gefördert!" })} +${Number(r?.fanGain || 0).toLocaleString("en-US")} fans${r?.graduates?.[0] ? ` · ${r.graduates[0].name} (${r.graduates[0].rating} OVR) scouted!` : ""}`),
                  })
                )
              ),
            ],
          },
          right: {
            title: tr({ en: "National Hero Impact & Graduates", ru: "Статус героя и Выпускники", de: "Einfluss & Talente" }),
            nodes: [
              ui.scroll(
                "ig-lp/gr-r",
                ui.panel(
                  tr({ en: "National Standing & Active Career Perks", ru: "Статус в стране и Активные бонусы", de: "Status & Karriere-Boni" }),
                  ui.big([
                    { label: tr({ en: "Fan Bonus", ru: "Бонус фанов", de: "Fan-Bonus" }), value: `+${imp.fanGainBonusPct || 0}%` },
                    { label: tr({ en: "Hate Shield", ru: "Щит от хейта", de: "Hate-Schild" }), value: `${Math.round((imp.hateShield || 0) * 100)}%` },
                    { label: tr({ en: "Protégés", ru: "Талантов", de: "Talente" }), value: String(grads.length) },
                  ]),
                  ui.kv([
                    [tr({ en: "Hero Rank", ru: "Ранг героя", de: "Rang" }), tr(imp.heroRank || "Not Started"), imp.ambassador ? "good" : ""],
                    [tr({ en: "Regen Boost", ru: "Буст OVR/POT", de: "Talent-Bonus" }), `+${imp.ratingBoost || 0} OVR · +${imp.extraRegens || 0}/season`],
                    [tr({ en: "Total Invested", ru: "Всего вложено", de: "Investiert" }), fmtMoney(v.grants.totalSpent || 0)],
                  ])
                ),
                ui.panel(
                  `${tr({ en: "Academy Graduates", ru: "Выпускники твоей программы", de: "Deine Talente" })} (${grads.length})`,
                  grads.length
                    ? grads.map((g) => h("div", { class: "lp-grad" }, h("div", null, h("b", null, `${g.name} (${g.age}y · ${g.playstyle})`), h("small", null, ` · ${g.clubName}`)), h("b", { class: "g-up" }, `${g.rating} OVR / ${g.potential} POT`)))
                    : ui.line(tr({ en: "Fund your first Local Youth Cup to immediately graduate a 16yo prodigy who admires your career (+28 loyalty)!", ru: "Оплати первый локальный кубок — сразу появится реальный 16-летний талант твоей страны (+28 лояльности к тебе)!", de: "Fördere deinen ersten Cup für dein erstes 16-jähriges Talent (+28 Loyalität)!" }), "dim")
                )
              ),
            ],
          },
        };
      }

      // Default part: Clean 3-Subcategory Architecture (Home Hosting | Car Paddock & Vlogs | LAN Tunnel Fit) — ZERO clutter or clipped buttons!
      const rookie = v.squad.find((x) => x.rookieEligible);
      const vibeDef = (v.eventVibes || []).find((x) => x.id === hostVibe) || { id: "standard", costMult: 1 };
      const estHostCost = v.homeTier ? Math.round(v.homeTier.cost * (vibeDef.costMult || 1) * v.scale) : 0;
      const evDil = v.pendingEventDilemma?.def || null;
      const guests = v.squad || [];
      if (vlogGuestIdx >= guests.length) vlogGuestIdx = 0;
      const pickedMate = guests[vlogGuestIdx] || null;
      const activeSp = (v.activeSponsors || [])[0] || null;

      const cats = [
        {
          id: "home_cat",
          color: "#4fd48b",
          title: tr({ en: "Home Events & Watch Parties", ru: "Домашние вечеринки и Буткемп", de: "Home-Events & Watch-Partys" }),
          sub1: evDil ? tr({ en: "ACTION: Mid-night dilemma waiting!", ru: "ДЕЙСТВИЕ: Ждёт ночная дилемма!", de: "AKTION: Entscheidung wartet!" }) : v.homeId ? `${tr({ en: "Residence", ru: "Жильё", de: "Wohnung" })}: ${v.homeId.toUpperCase()} · ${fmtMoney(estHostCost)}` : tr({ en: "Buy a home in Wealth → Home", ru: "Купи жильё в Деньги → Дом", de: "Haus in Vermögen → Zuhause" }),
          sub2: tr({ en: "Squad-wide chemistry, morale & form trade-offs", ru: "Химия, мораль и форма всего состава", de: "Chemie, Moral & Form für das Team" }),
          side: evDil ? "!" : v.homeId ? v.homeId.toUpperCase() : tr({ en: "LOCKED", ru: "ЗАКРЫТО", de: "GESPERRT" }),
        },
        {
          id: "car_cat",
          color: "#a855f7",
          title: tr({ en: "Car Paddock & Vlog Studio", ru: "Авто-паддок и Влог-студия", de: "Auto-Paddock & Vlog-Studio" }),
          sub1: v.carId ? `${tr({ en: "Garage", ru: "Авто", de: "Auto" })}: ${v.carId.toUpperCase()}${pickedMate ? ` · ${pickedMate.name}` : ""}` : tr({ en: "Buy a car in Wealth → Luxury", ru: "Купи авто в Деньги → Люкс", de: "Auto in Vermögen → Luxus" }),
          sub2: tr({ en: "Car vlogs, LAN hypercar flex & rookie gifts", ru: "Авто-влоги, приезд на LAN и подарок новичку", de: "Auto-Vlogs, Hypercar-Ankunft & Geschenk" }),
          side: v.carId ? v.carId.toUpperCase() : tr({ en: "NO CAR", ru: "НЕТ АВТО", de: "KEIN AUTO" }),
        },
        {
          id: "lan_cat",
          color: "#e5b453",
          title: tr({ en: "LAN Tunnel Walk Fit", ru: "Образ на LAN-сцену", de: "LAN-Tunnel-Look" }),
          sub1: v.tunnelFit ? `${tr({ en: "Active Look", ru: "Активный образ", de: "Aktiv" })}: ${v.tunnelFit.style.toUpperCase()}` : tr({ en: "Choose your media-day style", ru: "Выбери стиль для медиа-дня", de: "Wähle deinen Stil" }),
          sub2: tr({ en: "Boosts brand deals, merch (+28%), or coach trust", ru: "Буст сделок, мерча (+28%) или доверия тренера", de: "Boost für Deals, Merch oder Coach" }),
          side: v.tunnelFit ? v.tunnelFit.style.toUpperCase() : "PICK",
        },
      ];

      const ldLife = ui.listDetail({
        id: "ig-lp/cats",
        card: true,
        items: cats,
        key: (c) => c.id,
        row: (c) => ({
          art: iconBadge(c.id, c.color),
          title: c.title,
          lines: [c.sub1, c.sub2],
          side: c.side,
        }),
        detail: (c) => {
          if (c.id === "home_cat") {
            if (!v.homeTier) {
              return [
                ui.panel(
                  tr({ en: "Home Events Locked", ru: "Нужно собственное жильё", de: "Zuhause erforderlich" }),
                  ui.inset(ui.line(tr({ en: "Rent or buy a Flat, House, or Villa under Wealth → Home to host team parties, LAN watch parties, and home bootcamps.", ru: "Сними или купи квартиру, дом или виллу в разделе Деньги → Дом, чтобы собирать команду на вечеринки, просмотры LAN и домашние буткемпы.", de: "Miete oder kaufe zuerst ein Zuhause unter Vermögen → Zuhause." }), "dim"))
                ),
              ];
            }
            return [
              evDil
                ? ui.panel(
                    `🌙 ${tr(evDil.title)}`,
                    ui.line(tr(evDil.desc), "g-warn"),
                    ...evDil.choices.map((ch, idx) =>
                      ui.row({
                        key: `ig-lp/ed/${ch.id}`,
                        first: idx === 0,
                        title: tr(ch.label),
                        sub: [ch.chem ? `+${ch.chem} Chem` : "", ch.form ? `${ch.form > 0 ? "+" : ""}${ch.form} Form` : "", ch.fans ? `+${ch.fans} fans` : ""].filter(Boolean).join(" · "),
                        side: "PICK",
                        run: () => igAct(page, "eventDilemma", { choiceId: ch.id }, { en: "Mid-night choice resolved!", ru: "Ночное решение принято!", de: "Entscheidung getroffen!" }),
                      })
                    )
                  )
                : null,
              ui.panel(
                `${tr({ en: "Step 1: Vibe Budget", ru: "Шаг 1: Формат и бюджет", de: "Schritt 1: Budget" })} (${fmtMoney(estHostCost)})`,
                ui.buttons(
                  ...(v.eventVibes || []).map((vb) =>
                    ui.button(`ig-lp/vb/${vb.id}`, tr(vb.label) + (hostVibe === vb.id ? " ✓" : ""), () => { hostVibe = vb.id; page.draw(); })
                  )
                )
              ),
              ui.panel(
                tr({ en: "Step 2: Choose Event Type", ru: "Шаг 2: Выбери событие", de: "Schritt 2: Event wählen" }),
                ui.row({
                  key: "ig-lp/party",
                  title: tr(v.careerMode === "manager" ? { en: "Club Bonding Dinner", ru: "Клубный ужин команды", de: "Team-Dinner" } : { en: "Host Team Party", ru: "Провести вечеринку дома", de: "Team-Party" }),
                  sub: tr({ en: "+Chem & Morale for all guests · mild hangover · mid-night choice", ru: "+Химия и мораль всем · лёгкое похмелье · ночная дилемма", de: "+Chemie & Moral · Entscheidung" }),
                  side: fmtMoney(estHostCost),
                  run: () => igAct(page, "host", { style: "party", vibe: hostVibe }, { en: "Party started! Resolve the mid-night dilemma.", ru: "Вечеринка началась! Реши дилемму выше.", de: "Party gestartet!" }),
                }),
                ui.row({
                  key: "ig-lp/watch",
                  title: tr({ en: "RLCS LAN Watch Party", ru: "Совместный просмотр LAN", de: "LAN Watch-Party" }),
                  sub: tr({ en: "+Chem & slight +Form from VOD study · couch hot-take choice", ru: "+Химия и +Форма от разбора матчей · выбор тейков на Y", de: "+Chemie & +Form durch VODs" }),
                  side: fmtMoney(estHostCost),
                  run: () => igAct(page, "host", { style: "watch_party", vibe: hostVibe }, { en: "Watch Party live! Pick your couch choice.", ru: "Просмотр LAN идёт! Сделай выбор выше.", de: "Watch-Party läuft!" }),
                }),
                v.homeTier.allowBootcamp
                  ? ui.row({
                      key: "ig-lp/bootcamp",
                      title: tr({ en: "Home Bootcamp", ru: "Домашний буткемп", de: "Home-Bootcamp" }),
                      sub: tr({ en: "+Form & +Chem for entire squad (House/Villa)", ru: "+Форма и +Химия всему составу (Дом/Вилла)", de: "+Form & +Chemie fürs Team" }),
                      side: fmtMoney(estHostCost),
                      run: () => igAct(page, "host", { style: "bootcamp", vibe: hostVibe }, { en: "Home bootcamp complete!", ru: "Домашний буткемп проведён!", de: "Bootcamp beendet!" }),
                    })
                  : null,
                v.homeTier.allowCrossClub && v.crossCandidates.length
                  ? ui.row({
                      key: "ig-lp/gala",
                      title: tr({ en: "Villa Cross-Club Gala", ru: "Вечеринка на Вилле (другие орги)", de: "Villa-Gala" }),
                      sub: tr({ en: "Invite rival stars — paparazzi leak & camera dilemma", ru: "Звёзды других клубов — риск слива папарацци", de: "Stars anderer Clubs – Leak-Risiko" }),
                      side: "VILLA",
                      run: () => igAct(page, "host", { style: "party", vibe: hostVibe, guestIds: [...v.squad.map((x) => x.id), ...v.crossCandidates.slice(0, 2).map((x) => x.id)] }, { en: "Villa gala live!", ru: "Вечеринка на вилле началась!", de: "Villa-Gala läuft!" }),
                    })
                  : null
              ),
            ];
          }

          if (c.id === "car_cat") {
            if (!v.carId) {
              return [
                ui.panel(
                  tr({ en: "No Car Owned Yet", ru: "У тебя пока нет автомобиля", de: "Noch kein Auto" }),
                  ui.inset(ui.line(tr({ en: "Buy a Compact, Coupe, or Hypercar under Wealth → Luxury to unlock the Car Vlog Studio and Hypercar LAN Arrivals.", ru: "Купи автомобиль в разделе Деньги → Люкс, чтобы открыть студию авто-влогов и эффектные приезды на арену LAN.", de: "Kaufe zuerst ein Auto unter Vermögen → Luxus." }), "dim")),
                  rookie
                    ? ui.row({
                        key: "ig-lp/gift",
                        title: tr({ en: `Gift Car to Rookie ${rookie.name}`, ru: `Подарить авто новичку ${rookie.name}`, de: `Auto an ${rookie.name}` }),
                        sub: tr({ en: "+26 Loyalty, morale boost & wholesome Boostcord DM", ru: "+26 Лояльности, буст морали и сообщение в Boostcord", de: "+26 Loyalität" }),
                        side: fmtMoney(18000 * v.scale),
                        run: () => igAct(page, "giftCar", { mateId: rookie.id }, { en: `Car gifted to ${rookie.name}!`, ru: `Ты подарил машину ${rookie.name}!`, de: "Auto geschenkt!" }),
                      })
                    : null
                ),
              ];
            }
            const conceptShort = { tour: { en: "Tour & Q&A", ru: "Обзор", de: "Tour" }, roadtrip: { en: "24h Trip", ru: "Роудтрип", de: "24h Trip" }, hottakes: { en: "Hot-Takes", ru: "Тейки", de: "Hot-Takes" } };
            return [
              ui.panel(
                tr({ en: "Car Vlog Production Studio", ru: "Продакшн авто-влога", de: "Auto-Vlog-Studio" }),
                ui.kv([
                  [tr({ en: "Car", ru: "Авто", de: "Auto" }), v.carId.toUpperCase()],
                  [tr({ en: "Co-Star", ru: "Гость", de: "Gast" }), pickedMate ? pickedMate.name : tr({ en: "Need squad/stack", ru: "Нужен тиммейт", de: "Team nötig" })],
                  [tr({ en: "Sponsor Plug", ru: "Реклама", de: "Sponsor" }), activeSp ? (vlogPlugSponsor ? `${activeSp.brand} (+45% $)` : tr({ en: "Off", ru: "Выкл", de: "Aus" })) : tr({ en: "None", ru: "Нет", de: "Keiner" })],
                ]),
                ui.buttons(
                  ...(v.vlogConcepts || []).map((vc) =>
                    ui.button(`ig-lp/vc/${vc.id}`, tr(conceptShort[vc.id] || vc.label) + (vlogConcept === vc.id ? " ✓" : ""), () => { vlogConcept = vc.id; page.draw(); })
                  )
                ),
                guests.length > 1 || activeSp
                  ? ui.buttons(
                      guests.length > 1 ? ui.button("ig-lp/vg", `${tr({ en: "Guest", ru: "Гость", de: "Gast" })}: ${pickedMate?.name || "—"} ▸`, () => { vlogGuestIdx = (vlogGuestIdx + 1) % guests.length; page.draw(); }) : null,
                      activeSp ? ui.button("ig-lp/vsp", `${tr({ en: "Ad Plug", ru: "Реклама", de: "Ad" })}: ${vlogPlugSponsor ? "ON ✓" : "OFF"}`, () => { vlogPlugSponsor = !vlogPlugSponsor; page.draw(); }) : null
                    )
                  : null,
                ui.row({
                  key: "ig-lp/vlog",
                  title: tr({ en: "Film & Publish Car Vlog", ru: "Снять и выложить авто-влог", de: "Auto-Vlog drehen" }),
                  sub: tr((v.vlogConcepts || []).find((x) => x.id === vlogConcept)?.desc || { en: "+Views, +Fans, Y reply & Boostcord DM", ru: "+Просмотры, +Фаны, ответ в Y и Boostcord", de: "+Aufrufe & Fans" }),
                  side: "FILM",
                  run: () => igAct(page, "carVlog", { mateId: pickedMate?.id, concept: vlogConcept, plugSponsor: vlogPlugSponsor && !!activeSp, sponsorId: activeSp?.id }, (r) => `${r?.views?.toLocaleString("en-US") || 0} views · +$${Number(r?.revenue || 0).toLocaleString("en-US")}`),
                })
              ),
              ui.panel(
                tr({ en: "Paddock Actions", ru: "Действия с авто", de: "Paddock-Aktionen" }),
                ui.row({
                  key: "ig-lp/flex",
                  title: tr({ en: "Hypercar LAN Arrival Flex", ru: "Приезд на арену LAN", de: "Hypercar-Ankunft" }),
                  sub: tr({ en: "Huge hype — but meme backlash if swept 0-3!", ru: "Огромный хайп — но мемы если проиграешь 0-3!", de: "Mega-Hype – Spott bei 0:3!" }),
                  side: v.carId === "coupe" || v.carId === "hyper" ? "FLEX" : "COUPE+",
                  off: !(v.carId === "coupe" || v.carId === "hyper"),
                  run: () => igAct(page, "hypercarArrival", {}, { en: "Arena car arrival armed!", ru: "Приезд на арену запланирован!", de: "Ankunft aktiv!" }),
                }),
                rookie
                  ? ui.row({
                      key: "ig-lp/gift",
                      title: tr({ en: `Gift Car to Rookie ${rookie.name}`, ru: `Подарить авто ${rookie.name}`, de: `Auto an ${rookie.name}` }),
                      sub: tr({ en: "+26 Loyalty & wholesome Boostcord moment", ru: "+26 Лояльности и тёплое сообщение в Boostcord", de: "+26 Loyalität" }),
                      side: "GIFT",
                      run: () => igAct(page, "giftCar", { mateId: rookie.id }, { en: `Car gifted to ${rookie.name}!`, ru: `Ты подарил машину ${rookie.name}!`, de: "Auto geschenkt!" }),
                    })
                  : null
              ),
            ];
          }

          // LAN Tunnel Walk Fit subcategory
          return [
            ui.panel(
              tr({ en: "Choose Your LAN Media-Day Look", ru: "Выбери образ на медиа-день LAN", de: "Wähle deinen LAN-Look" }),
              ui.line(tr({ en: "Unlocks with a Pro Club contract or 75+ OVR. Active for 14 days and directly boosts merch, sponsors, or coach trust.", ru: "Открывается с про-клубом или на 75+ OVR. Действует 14 дней и напрямую влияет на мерч, спонсоров или доверие тренера.", de: "Ab Pro-Club oder 75+ OVR – gilt 14 Tage." }), "dim"),
              ui.row({
                key: "ig-lp/fit-lux",
                title: tr({ en: "Luxury Paddock Fit", ru: "Люкс-образ (часы и бренд)", de: "Luxus-Look" }),
                sub: tr({ en: "+35% brand deal appeal · +1,800 fans · higher media pressure", ru: "+35% к престижу сделок · +1,800 фанов · выше давление СМИ", de: "+35 % Deals · +1.800 Fans" }),
                side: v.tunnelFit?.style === "luxury" ? "ACTIVE" : v.hasWatch ? "FREE" : fmtMoney(2500 * v.scale),
                on: v.tunnelFit?.style === "luxury",
                run: () => igAct(page, "tunnelFit", { style: "luxury" }, { en: "Luxury LAN fit set!", ru: "Люкс-образ выбран!", de: "Luxus aktiv!" }),
              }),
              ui.row({
                key: "ig-lp/fit-merch",
                title: tr({ en: "Signature Own Merch", ru: "Собственный мерч", de: "Eigener Merch" }),
                sub: tr({ en: "+28% Merch Drop sell-through · +900 fans", ru: "+28% к продажам твоего дропа мерча · +900 фанов", de: "+28 % Merch-Verkäufe · +900 Fans" }),
                side: v.tunnelFit?.style === "merch" ? "ACTIVE" : "+28%",
                on: v.tunnelFit?.style === "merch",
                run: () => igAct(page, "tunnelFit", { style: "merch" }, { en: "Own Merch fit set (+28% drop boost)!", ru: "Свой мерч выбран (+28% к продажам)!", de: "Merch-Look aktiv!" }),
              }),
              ui.row({
                key: "ig-lp/fit-hood",
                title: tr({ en: "Org Hoodie (Locked In)", ru: "Худи орги (Максимальный фокус)", de: "Org-Hoodie" }),
                sub: tr({ en: "+4 Coach Trust · -30% media pressure", ru: "+4 доверие тренера · -30% давление СМИ", de: "+4 Coach-Vertrauen" }),
                side: v.tunnelFit?.style === "hoodie" ? "ACTIVE" : "+TRUST",
                on: v.tunnelFit?.style === "hoodie",
                run: () => igAct(page, "tunnelFit", { style: "hoodie" }, { en: "Org Hoodie fit set (+Coach Trust)!", ru: "Худи орги выбрано (+доверие тренера)!", de: "Org-Hoodie aktiv!" }),
              })
            ),
          ];
        },
        run: () => {},
      });

      return {
        left: { title: tr({ en: "Lifestyle Categories", ru: "Разделы Лайфстайл+", de: "Lifestyle-Bereiche" }), nodes: [ldLife.list] },
        right: { title: tr({ en: "Controls & Choices", ru: "Управление и Выборы", de: "Optionen" }), nodes: [ui.scroll("ig-lp/cat-r", ldLife.detail)] },
      };
    },
  }));

  ctx.ingame.page("lifestyle-plus.museum", (ui) => ({
    title: { en: "Trophy Room", ru: "Трофейная комната", de: "Trophäenraum" },
    sub: () => tr({ en: "Interactive museum of titles, Pick'Em coins, club jerseys & creator plaques", ru: "Музей кубков, монет Pick'Em, джерси клубов и медиа-наград", de: "Pokale, Pick'Em-Münzen, Trikots & Media-Vitrine" }),
    load: () => ctx.invoke("view"),
    parts: [
      { id: "trophies", title: { en: "Trophies & Coins", ru: "Кубки и Монеты", de: "Pokale & Münzen" } },
      { id: "jerseys", title: { en: "Jerseys & Media", ru: "Джерси и Медиа", de: "Trikots & Media" } },
    ],
    view: (v, part) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("trophy", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };
      const m = v.museum;
      if (part === "jerseys") {
        return {
          left: {
            title: tr({ en: "Club Jersey Wall", ru: "Стена джерси", de: "Trikotwand" }),
            nodes: [
              ui.panel(
                tr({ en: "Every Club You Represented", ru: "Все твои клубы", de: "Alle deine Clubs" }),
                m.jerseys.length
                  ? h("div", { class: "lp-jgrid" }, ...m.jerseys.map((j) => h("div", { class: "lp-jcard", style: `--jc:${j.color || "#e5b453"}` }, h("b", null, j.name), h("small", null, `${tr({ en: "Seasons", ru: "Сезоны", de: "Saisons" })}: ${(j.seasons || []).join(", ") || "—"}`))))
                  : ui.line(tr({ en: "Sign with pro clubs to hang their jerseys on your wall.", ru: "Подписывайся за клубы — их джерси появятся здесь.", de: "Unterschreibe bei Clubs für Trikots." }), "dim")
              ),
            ],
          },
          right: {
            title: tr({ en: "Media & Merch Showcase", ru: "Медиа-витрина и Мерч", de: "Media- & Merch-Vitrine" }),
            nodes: [
              ui.panel(
                tr({ en: "Creator Plaques & Limited Drops", ru: "Кнопки YouTube, Twitch и дропы мерча", de: "Auszeichnungen & Drops" }),
                ...(m.mediaPlaques.length
                  ? m.mediaPlaques.map((p, i) => ui.row({ key: `ig-mp/${p.id || i}`, title: p.title, side: String(p.tier || "").toUpperCase() }))
                  : [ui.line(tr({ en: "Reach 100K subs, Twitch Partner, or release a merch drop to unlock plaques.", ru: "Достигни 100K подписчиков, Twitch Partner или выпусти дроп мерча.", de: "Erreiche 100K Abos, Twitch Partner oder einen Merch-Drop." }), "dim")])
              ),
            ],
          },
        };
      }
      return {
        left: {
          title: tr({ en: "Trophy Shelf & Pick'Em Coins", ru: "Стеллаж кубков и монет Pick'Em", de: "Pokalregal & Münzen" }),
          nodes: [
            ui.scroll(
              "ig-lp/trophies",
              ui.panel(
                null,
                m.trophies.length
                  ? h("div", { class: "lp-jgrid" }, ...m.trophies.map((t) => h("div", { class: "lp-tcard" }, h("b", null, t.title), h("small", null, `${String(t.kind || "trophy").toUpperCase()}${t.date ? ` · ${t.date}` : ""}`))))
                  : ui.line(tr({ en: "Win RLCS titles, MVPs, or Major Pick'Em coins to fill your museum.", ru: "Выигрывай титулы RLCS, MVP или монеты Pick'Em, чтобы заполнить витрину.", de: "Gewinne Titel oder Pick'Em-Münzen für dein Museum." }), "dim")
              )
            ),
          ],
        },
        right: {
          title: tr({ en: "Museum Overview", ru: "Сводка музея", de: "Übersicht" }),
          nodes: [
            ui.panel(
              tr({ en: "Career Cabinet", ru: "Коллекция", de: "Sammlung" }),
              ui.big([
                { label: tr({ en: "Trophies", ru: "Кубки", de: "Pokale" }), value: String(m.trophies.length) },
                { label: tr({ en: "Jerseys", ru: "Джерси", de: "Trikots" }), value: String(m.jerseys.length) },
                { label: tr({ en: "Plaques", ru: "Витрина", de: "Vitrine" }), value: String(m.mediaPlaques.length) },
              ]),
              ui.kv([[tr({ en: "Nation Ambassador", ru: "Амбассадор страны", de: "Botschafter" }), m.ambassador ? tr({ en: "YES", ru: "ДА", de: "JA" }) : tr({ en: "Not yet", ru: "Пока нет", de: "Noch nicht" }), m.ambassador ? "good" : ""]])
            ),
          ],
        },
      };
    },
  }));
};
