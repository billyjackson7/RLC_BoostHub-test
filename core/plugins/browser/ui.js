"use strict";

/**
 * The browser: Y, YouTube, Twitch and Discord as four tabs of one window, over the menu inside Rocket League and
 * over the hub's own window. A tab is made when it is first looked at and stays as it was left (its page, its place in
 * the list, what stands in a field), hidden with content-visibility so that it costs nothing meanwhile.
 *
 * The pages are the real ones: YouTube and Twitch come from the social hub (creator-hub: mount), the chats from social
 * (boostcord.js), and Y is the game's own Y window, framed by the browser: it lies in the game's part of the page, so
 * while its tab is open the browser steps out of the way of keys and controller and only keeps its bars.
 *
 * Keys: B, on the controller View or Create / the touchpad, opens and closes (input.js "browser"; Alt+B still does), L1/R1 (1/3, Q/E) the tabs, B / Esc one page back, on a tab's first page out of the browser.
 */
module.exports = function activate(ctx) {
  const A = ctx.browserAddress || (typeof require === "function" ? require("./address") : null);
  const B = ctx.browserBoostcord || (typeof require === "function" ? require("./boostcord") : null);
  if (!A || !B || typeof RLC === "undefined") return;
  // past the look of the menu inside Rocket League (ctx.ui.addStyle dresses every colour in it): the sites keep theirs
  for (const at of [RLC.shell, RLC.shell.overlays]) at.addStyle(ctx.browserStyle || (typeof require === "function" ? require("./style") : ""));
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = ctx.t;
  const de = document.documentElement;
  const ingame = de.classList.contains("rlc-ingame");
  const overlays = () => RLC.shell.overlays;
  const hub = () => RLC.creatorHub || null;
  const g = ctx.game;
  const safe = (fn, d) => {
    try {
      const v = fn();
      return v == null ? d : v;
    } catch (e) {
      ctx.log.warn("browser:", e);
      return d;
    }
  };

  /** @type {any} the open window: { ov, el, parked, tab, tabs, back } */
  let win = null;
  /** what outlives the window: every tab with its page and its way back */
  /** @type {Map<string, any>} */ const tabs = new Map();
  let last = "y";

  const me = () => {
    const c = (g.snapshot() || {}).career || {};
    const p = (c.players || []).find((/** @type {any} */ x) => x && x.id === c.userPlayerId) || (c.teams || []).find((/** @type {any} */ x) => x && x.id === c.userTeamId) || {};
    return { handle: p.name || "" };
  };
  const inCareer = () => !!(g.snapshot() || {}).career;

  // ------------------------------------------------------------------ the tabs

  const yWindow = () => /** @type {HTMLElement | null} */ (document.querySelector("#office-root .office-window.ow-x, #office-root .xs"));
  /** the page Y shows, from its own rail */
  const yPage = () => {
    const on = document.querySelector("#office-root .xs-nav.on[data-view]");
    const v = on && on.getAttribute("data-view");
    return v === "notifications" || v === "profile" ? v : "home";
  };

  /** pages of the career that live in here and nowhere else: the menus do not list them, whatever opens one lands on its site */
  const MOVED = /** @type {Record<string, () => [string, string]>} */ ({
    "creator-hub.hub": () => [hub() && hub().live && hub().live() ? "twitch" : ["y", "youtube", "twitch"].includes(last) ? last : "youtube", ""],
    "creator-career.boostok": () => ["boostok", ""],
    "creator-career.main": () => ["studio", ""],
    "creator-challenges.main": () => ["studio", "challenges"],
    "clips.main": () => ["studio", "clips"],
    "montage.main": () => ["studio", "montage"],
    "own-server.main": () => ["boostcord", "server"],
    "boosting.main": () => ["boostcord", "boosting"],
    "road-to-pro.discord": () => ["boostcord", "road"],
  });
  const tabThere = (id) => {
    const x = RLC.shell.tabs.get(id);
    return !!x && !!x.render && safe(() => (x.visible ? x.visible() : true), false);
  };
  /**
   * A page of the hub inside a site: drawn by its own plugin's classic page. What it wants to say in the page head
   * stands over it, and a redraw of the hub's page draws it again.
   */
  /** @type {Map<HTMLElement, { id: string, off: any, draw: () => void }>} */ const guests = new Map();
  const guest = {
    has: tabThere,
    badge: (id) => Number(safe(() => RLC.shell.tabBadge(RLC.shell.tabs.get(id)), 0)) || 0,
    leave(el) {
      const x = guests.get(el);
      if (x && typeof x.off === "function") safe(() => x.off(), null);
      guests.delete(el);
    },
    /** @param {string} id @param {HTMLElement} el @param {any} [site] what the page can do with the address bar (guestSite) */
    draw(id, el, site) {
      guest.leave(el);
      const x = /** @type {any} */ ({ id, off: null });
      const top = h("div", { class: "bb-gtop" });
      const box = h("div", { class: "bb-guest" });
      const api = { id, h, site: site || null, icon: ctx.icon, t, refresh: () => x.draw(), toast: (m, k) => ctx.ui.toast(m, k), close, select: (to) => ctx.ui.select(to), head: (def) => def && top.replaceChildren(...["title", "sub", "center", "action"].map((k) => (def[k] ? h("span", { class: "g-" + k }, def[k] && def[k].nodeType || Array.isArray(def[k]) ? def[k] : t(def[k])) : "")).filter(Boolean)) };
      x.draw = () => {
        if (typeof x.off === "function") safe(() => x.off(), null);
        const at = el.scrollTop;
        ctx.dom.keepFocus(box, () => {
          box.textContent = "";
          x.off = safe(() => RLC.shell.tabs.get(id).render(box, api), null);
        });
        el.scrollTop = at;
      };
      el.replaceChildren(top, box);
      guests.set(el, x);
      x.draw();
    },
    again() {
      if (tabs.has("boostcord")) tabs.get("boostcord").tick();
      // a page that can fill in what is new by itself does that (its cleanup has refresh): a film on it runs on
      for (const [el, x] of guests) if (win && el.isConnected && el.closest(".bb-view.on") && !(x.off && typeof x.off.refresh === "function" && safe(() => x.off.refresh(), false))) x.draw();
    },
  };
  /** a site made of pages of the hub: { page: tab }; more than one get a row of buttons */
  function guestSite(id, pages) {
    const row = h("div", { class: "bb-sub" });
    const body = h("div", { class: "bb-gbody" });
    const el = h("div", { class: "bb-view " + id }, h("div", { class: "bb-page" }, row, body));
    /**
     * For a page with pages of its own (BoosTok's profiles and clips): the address it stands on, a step to another one, the
     * same step under another address, and back (false: nothing to go back to). It sets show(page) and then changes by
     * itself instead of being drawn anew.
     */
    const site = {
      page: "", show: /** @type {any} */ (null),
      /** a page that uses a button itself (BoosTok: up and down are the next clip): true when it did @type {any} */ action: null,
      go: (/** @type {string} */ page) => go({ page }),
      put: (/** @type {string} */ page) => (tabNow(id).trail.put({ page, params: {} }), (site.page = page), drawBars()),
      back: () => !!win && step(-1),
      message: writeTo,
    };
    return {
      el, site,
      first: { page: "" },
      show(at, fresh) {
        const there = pages.filter((x) => tabThere(x.tab));
        const now = there.find((x) => x.page === at.page) || there[0];
        row.replaceChildren(...(there.length > 1 ? there.map((x) => h("button", { class: x === now ? "on" : "", "data-focus-key": "bb/s/" + x.page, onclick: () => go({ page: x.page }) }, t(x.title))) : []));
        el.scrollTop = 0;
        site.page = at.page || "";
        if (now && !fresh && site.show && (guests.get(body) || {}).id === now.tab) return site.show(site.page);
        if (now) guest.draw(now.tab, body, site);
        else body.replaceChildren(none("play", L("In dieser Karriere nicht da", "Not there in this career")));
      },
      leave: () => guest.leave(body),
      unread: () => pages.reduce((n, x) => n + (tabThere(x.tab) ? guest.badge(x.tab) : 0), 0),
    };
  }
  /** BoosTok's own addresses (profiles, clips, a search), which address.js takes for its first page; null for any other */
  const tokPage = (/** @type {any} */ text) => {
    const m = /^(?:https?:\/\/)?(?:www\.)?(?:boostok(?:\.app)?|tiktok(?:\.com)?)\/((?:@|tag\/|search\/)[^?#]+)/i.exec(String(text || "").trim());
    return m ? m[1].replace(/\/+$/, "") : null;
  };
  /** a message to somebody of the career or a creator: their conversation in Discord, or the side panel for a stranger @param {{ pid?: any, name: string }} a */
  async function writeTo(a) {
    const s = RLC.social;
    const rows = s && s.on && s.on() ? await s.rows().catch(() => []) : null;
    if (!win) return;
    if (!rows) return ctx.ui.toast(L("Die Nachrichten sind ausgeschaltet (Plugins: Freunde & Nachrichten).", "Messages are switched off (Plugins: Friends & messages)."), "info");
    const row = rows.find((/** @type {any} */ r) => (a.pid != null ? r.key === "p/" + a.pid : r.group === "creators" && r.name === a.name));
    if (row) return open("boostcord"), go({ page: "dm", params: { group: row.group, key: row.key, name: row.name } });
    if (a.pid != null) return close(), ctx.events.emit("social:open", { pid: a.pid });
    // creators answer to one thing: a video together
    ctx.ui.toast(t(L("{name} liest hier keine Nachrichten. Frag auf YouTube nach einem gemeinsamen Video.", "{name} does not read messages here. Ask for a video together on YouTube."), { name: a.name }), "info");
    open("youtube", "collab");
  }
  const STUDIO = [
    { page: "", tab: "creator-career.main", title: L("Szenen & Deals", "Scenes & deals") },
    { page: "montage", tab: "montage.main", title: L("Montage-Editor", "Montage editor") },
    { page: "clips", tab: "clips.main", title: L("Clips aus Rocket League", "Clips of Rocket League") },
    { page: "challenges", tab: "creator-challenges.main", title: L("Challenges", "Challenges") },
  ];
  /** the sites there are: one without a plugin behind it is not in the row */
  const sites = () => A.TABS.filter((x) => (x.id === "wiki" ? !!wikiSite() : x.id === "boostok" ? tabThere("creator-career.boostok") : x.id === "studio" ? STUDIO.some((y) => tabThere(y.tab)) : true));

  /** the Wiki belongs to the plugin "profiles" (site-ui.js) */
  const wikiSite = () => (RLC.profiles && RLC.profiles.site) || null;
  const MAKE = {
    wiki: () => {
      const body = h("div", { class: "bb-page" });
      const m = wikiSite().mount(body, { go: (page) => go({ page }), put: (page) => (tabNow("wiki").trail.put({ page, params: {} }), drawBars()) });
      return {
        el: h("div", { class: "bb-view wiki" }, body), first: { page: "" }, late: true, leave: m.leave, unread: () => 0,
        show: async (at) => (await m.show(at.page), win && win.tab === "wiki" && (drawBars(), focusIn(true))),
        find: (q) => ({ page: m.find(q) }), site: { action: m.action },
      };
    },
    boostok: () => ({ ...guestSite("boostok", [{ page: "", tab: "creator-career.boostok", title: "BoosTok" }]), find: (/** @type {string} */ q) => ({ page: q[0] === "@" ? q : "search/" + q }) }),
    studio: () => guestSite("studio", STUDIO),
    y: () => {
      const el = h("div", { class: "bb-view y" });
      return {
        el,
        first: { page: "home" },
        show(at, fresh) {
          if (yWindow() && !fresh) return;
          ctx.events.emit("y-social:open", { where: at.page === "notifications" ? "notifications" : "home" });
          // a career without that plugin: the game's window the game's way
          if (!yWindow()) safe(() => (g.set("xView", "home"), g.set("officeOpen", false), g.set("bigList", "x"), g.set("windowJustOpened", true), g.render()), null);
          if (!yWindow()) el.replaceChildren(none("chat", L("Y ist in dieser Karriere nicht da", "Y is not there in this career")));
        },
        unread: () => (hub() ? hub().newsCount("y") : 0),
      };
    },
    youtube: () => channel("youtube", { page: "" }, (at) => (at.page === "me" ? ["channel", { id: "youtube" }] : [at.page || "", at.params])),
    twitch: () => channel("twitch", { page: hub() && hub().live && hub().live() ? "stream" : "" }, (at) => (at.page === "me" ? ["channel", { id: "twitch" }] : [at.page || "", at.params])),
    boostcord: () => {
      const bc = B.createBoostcord(ctx, { onGo: (page, params) => go({ page, params }), guest });
      return { el: h("div", { class: "bb-view boostcord" }, bc.root), first: { page: "" }, show: (at) => bc.show(at.page, at.params), unread: () => (RLC.social ? RLC.social.unread() + RLC.social.open() : 0), find: bc.find, bc, tick: () => bc.load() };
    },
  };
  function channel(id, first, pageOf) {
    const body = h("div", { class: "bb-page" });
    const el = h("div", { class: "bb-view " + id }, body);
    const m = hub() ? hub().mount(body, (page, params) => (page === "back" ? step(-1) : go({ page: page === "channel" ? "me" : page, params: page === "channel" ? {} : params })), id) : null;
    const words = id === "youtube" ? L("YouTube ist gerade nicht da", "YouTube is not there right now") : L("Twitch ist gerade nicht da", "Twitch is not there right now");
    return {
      el,
      first,
      async show(at) {
        if (!m) return body.replaceChildren(none("play", words));
        el.scrollTop = 0;
        const [page, params] = pageOf(at);
        await m.show(page, params);
        hub().markSeen(id);
        if (win && win.tab === id) (drawBars(), focusIn(true));
      },
      late: true,
      use: () => m && m.use(),
      leave: () => m && m.leave(),
      unread: () => (hub() ? hub().newsCount(id) : 0),
      find: (words2) => {
        const tiles = [...body.querySelectorAll(".shb-vid")];
        const hit = tiles.find((x) => (x.textContent || "").toLowerCase().includes(String(words2).toLowerCase()));
        const key = hit && /video\/(\d+)$/.exec(hit.getAttribute("data-focus-key") || "");
        return key ? { page: "video", params: { id: Number(key[1]) } } : null;
      },
    };
  }
  const none = (icon, title) => ctx.ui.kit.empty({ icon, title });
  function tabNow(id) {
    let x = tabs.get(id);
    if (!x) {
      x = MAKE[/** @type {keyof typeof MAKE} */ (id)]();
      x.trail = A.trail(x.first);
      tabs.set(id, x);
    }
    return x;
  }

  // ------------------------------------------------------------------ the bars

  const strip = h("div", { class: "bb-strip", role: "tablist" });
  const bar = h("div", { class: "bb-bar" });
  let typed = false;
  const url = h("input", {
    class: "bb-url", type: "text", spellcheck: "false", maxlength: 120, "aria-label": t(L("Adresse", "Address")), "data-focus-key": "bb/url",
    onfocus: () => url.select(),
    oninput: () => (typed = true),
    onblur: () => ((typed = false), drawBars()),
    onkeydown: (/** @type {KeyboardEvent} */ e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      typed = false;
      visit(url.value);
      url.blur();
    },
  });
  const views = h("div", { class: "bb-views" });
  const frame = h("div", { class: "bb-win", role: "dialog", "aria-label": "Browser" }, strip, bar, views);

  const keysOf = (a) => (RLC.ingame && RLC.ingame.keys ? safe(() => RLC.ingame.keys(a), []) : []);
  function drawBars() {
    if (!win) return;
    const at = tabNow(win.tab).trail.now();
    const page = win.tab === "y" && yWindow() ? yPage() : at.page;
    const sig = JSON.stringify([win.tab, sites().map((x) => [x.id, count(x.id)]), RLC.shell.mode]);
    if (strip.dataset.sig !== sig) {
      strip.dataset.sig = sig;
      const [l, r] = keysOf("pages");
      ctx.dom.keepFocus(strip, () =>
        strip.replaceChildren(
          l || "",
          ...sites().map((x) => {
            const n = count(x.id);
            return h("button", { class: ["bb-tab", x.id === win.tab && "on"], role: "tab", "aria-selected": String(x.id === win.tab), "data-focus-key": "bb/tab/" + x.id, onclick: () => open(x.id) }, h("span", { class: "bb-fav " + x.id, "aria-hidden": "true" }), h("span", null, x.name), n ? h("em", { class: "bb-badge" }, n > 99 ? "99+" : String(n)) : null);
          }),
          r || "",
          h("i", { class: "bb-gap" }),
          h("button", { class: "bb-x", "data-focus-key": "bb/close", title: t(L("Schliessen", "Close")), "aria-label": t(L("Browser schliessen", "Close the browser")), onclick: close }, ctx.icon("close", 20))
        )
      );
    }
    const tr = tabNow(win.tab).trail;
    const nav = (id, icon, label, off, run) => h("button", { class: "bb-nav", "data-focus-key": "bb/" + id, disabled: off || null, title: t(label), "aria-label": t(label), onclick: run }, ctx.icon(icon, 20));
    const forward = nav("forward", "chevron", L("Vor", "Forward"), !tr.canForward(), () => step(1));
    const sig2 = JSON.stringify([tr.canBack(), tr.canForward()]);
    if (bar.dataset.sig !== sig2) {
      bar.dataset.sig = sig2;
      const had = bar.contains(url) && url === (/** @type {any} */ (url.getRootNode()).activeElement);
      if (!had) bar.replaceChildren(nav("back", "back", L("Zurück", "Back"), !tr.canBack(), () => step(-1)), forward, nav("reload", "refresh", L("Neu laden", "Reload"), false, reload), h("label", { class: "bb-omni" }, h("span", { class: "bb-lock", "aria-hidden": "true" }), url));
      else bar.dataset.sig = "";
    }
    if (!typed) url.value = A.urlOf({ tab: win.tab, page, params: at.params }, me());
  }
  const count = (id) => Number(safe(() => (tabs.get(id) ? tabs.get(id).unread() : id === "boostcord" ? (RLC.social ? RLC.social.unread() + RLC.social.open() : 0) : hub() ? hub().newsCount(id) : 0), 0)) || 0;
  const total = () => A.TABS.reduce((n, x) => n + count(x.id), 0);

  // ------------------------------------------------------------------ going somewhere

  /** the selection into the page; again: the page has only now come, and it stands on the bars @param {boolean} [again] */
  function focusIn(again) {
    if (!win || win.parked) return;
    if (ctx.input && ctx.input.pointer) return;
    requestAnimationFrame(() => {
      const view = tabNow(win ? win.tab : "y").el;
      const cur = ctx.focus.current;
      if (!win || win.parked || (cur && cur.isConnected && (view.contains(cur) || (!again && bar.contains(cur))))) return;
      const el = view.querySelector(".wk [data-focus-default]") || view.querySelector("[data-focus-default], button:not(:disabled), [tabindex='0']") || strip.querySelector(".bb-tab.on");
      if (el) ctx.focus.mark(el, true, true);
    });
  }
  function draw(fresh) {
    const x = tabNow(win.tab);
    for (const [id, y] of tabs) {
      if (!y.el.isConnected) views.append(y.el);
      y.el.classList.toggle("on", id === win.tab);
      y.el.inert = id !== win.tab;
    }
    park(win.tab === "y" && !!yWindow());
    if (x.use) x.use();
    if (fresh || !x.shown) {
      x.shown = true;
      x.show(x.trail.now(), fresh === "reload");
    } else if (x.tick) x.tick();
    else if (win.tab === "y" && !yWindow()) x.show(x.trail.now(), true);
    // (without Y in this career its tab has nothing of the game's: keys and controller stay here)
    if (win) park(win.tab === "y" && !!yWindow());
    drawBars();
    focusIn();
  }
  /** a page of the open tab */
  function go(to) {
    const x = tabNow(win ? win.tab : last);
    if (x.trail.go({ page: to.page || "", params: to.params || {} }) && win) draw(true);
  }
  function step(n) {
    const x = tabNow(win.tab);
    if (n < 0 ? x.trail.back() : x.trail.forward()) return draw(true), true;
    return false;
  }
  const reload = () => draw("reload");
  function visit(text) {
    const to = A.parse(text, win.tab);
    if (!to) return drawBars();
    if (to.tab === "boostok" && tokPage(text)) to.page = tokPage(text);
    if (to.tab !== win.tab) open(to.tab);
    const x = tabNow(to.tab);
    if (to.tab === "y") {
      if (to.page && yWindow()) press("x-go", { "data-view": to.page });
      return drawBars();
    }
    const hit = to.find && x.find ? x.find(to.find) : null;
    if (to.find && !hit) return ctx.ui.toast(t(L("«{q}» nicht gefunden", "\"{q}\" was not found"), { q: to.find }), "info"), drawBars();
    go(hit || to);
    drawBars();
  }
  function press(action, attrs) {
    const b = h("button", { type: "button", hidden: true, "data-action": action, ...attrs });
    (document.querySelector("#office-root .xs") || document.body).append(b);
    b.click();
    b.remove();
  }

  // ------------------------------------------------------------------ the window

  /** Y belongs to the game's part of the page: the browser's own layer lets keys and controller through to it */
  function park(on) {
    if (!win) return;
    const stack = overlays().stack;
    const i = stack.findIndex((/** @type {any} */ x) => x.el === win.el);
    if (on && i >= 0) (win.entry = stack[i]), stack.splice(i, 1);
    if (!on && i < 0 && win.entry) stack.unshift(win.entry);
    win.parked = on;
    win.el.classList.toggle("y", on);
    de.classList.toggle("bb-y", on);
  }
  const back = h("div", { id: "bb-back", "aria-hidden": "true" });
  document.body.append(back);

  /** a window of the game is open (a series being simulated, the report after a match, a contract): Y takes the same
   *  place in the game, and what stood there would be gone */
  const gameWindow = () => {
    const big = safe(() => (g.has("bigList") ? g.get("bigList") : null), null);
    return (!!big && big !== "x") || !!safe(() => (g.has("officeOpen") ? g.get("officeOpen") : false), false) || !!document.querySelector("#modal-root > *");
  };
  /** the page that is open when something inside the browser leads somewhere else: the browser goes, and stays away */
  function followed(was) {
    if (!win || win.tab !== was.tab) return;
    // (Y stays open behind the other tabs once it was looked at: only what this click opened counts)
    if (!was.y && yWindow()) return open("y");
    if (navNow() === was.seq && (was.game || !gameWindow())) return;
    win.was = null;
    close();
  }
  const navNow = () => (typeof ctx.ui.navSeq === "function" ? ctx.ui.navSeq() : 0);
  views.addEventListener("click", () => {
    if (!win || win.tab === "y") return;
    const was = { tab: win.tab, seq: navNow(), y: !!yWindow(), game: gameWindow() };
    for (const ms of [0, 250]) setTimeout(() => followed(was), ms);
  }, true);

  function open(id, page) {
    // (the Wiki is looked up from a profile or before a match: it lies over that window, which is there again afterwards. Y
    // takes the window's own place in the game)
    if (id === "wiki" ? false : (!win || (id || last) === "y") && !yWindow() && gameWindow()) return ctx.ui.toast(L("Schliesse zuerst das offene Fenster", "Close the open window first"), "info");
    if (!inCareer()) return ctx.ui.toast(L("Öffne zuerst eine Karriere", "Open a career first"), "info");
    const to = id || last;
    if (!win) {
      const tab = RLC.shell.activeTab && RLC.shell.activeTab();
      const ov = ctx.ui.overlay({ kind: "full", className: "bb-ov", dismiss: true, render: (body) => body.append(frame), onClose: gone });
      const el = /** @type {HTMLElement} */ (frame.closest(".rlc-ov"));
      win = { ov, el, tab: to, was: tab ? tab.id : null, page: RLC.shell.page, parked: false, entry: null };
      de.classList.add("bb-open");
      de.classList.toggle("bb-flat", ctx.settings.get("blur") === false);
      win.timer = setInterval(pulse, 2500);
    }
    win.tab = last = to;
    // (a page asked for by name: a step of its own, so Back leads to where the tab was)
    if (page != null && to !== "y" && tabNow(to).trail.go({ page, params: {} })) draw(true);
    else draw(false);
    if (typeof ctx.ui.update === "function") ctx.ui.update();
  }
  /** what is new meanwhile; Y closed by its own way out ends the browser too */
  function pulse() {
    if (!win) return;
    if (win.tab === "boostcord") tabNow("boostcord").tick();
    drawBars();
  }
  function closeY() {
    if (yWindow()) safe(() => (g.set("bigList", null), g.set("xReply", null), g.render()), null);
  }
  function gone() {
    const w = win;
    if (!w) return;
    win = null;
    clearInterval(w.timer);
    de.classList.remove("bb-open", "bb-y", "bb-flat");
    for (const x of tabs.values()) if (x.leave) x.leave();
    // the pages stay as they are, but nothing of them goes on meanwhile (a stream asks for its chat every few seconds)
    for (const id of ["youtube", "twitch", "y", "boostok", "wiki"]) if (tabs.has(id)) tabs.get(id).shown = false;
    closeY();
    // Y left the page that was open behind it: back to that one
    if (w.was && RLC.shell.tabs.has(w.was) && (RLC.shell.activeTab() || {}).id !== w.was) safe(() => RLC.shell.select(w.was), null);
    if (typeof ctx.ui.update === "function") ctx.ui.update();
  }
  function close() {
    if (!win) return;
    park(false);
    win.ov.close(null);
  }
  const toggle = () => (win ? close() : open());

  // the game drew its window anew or closed it (Esc in Y, the cross in Y)
  let seenY = false;
  try {
    ctx.hooks.after("hub:render", () => {
      // Y opened by a card, a message or a post: in the browser too, never beside it
      if (!win && yWindow() && inCareer()) return void setTimeout(() => !win && yWindow() && open("y"), 0);
      if (!win || win.tab !== "y") return void (seenY = false);
      const here = !!yWindow();
      if (seenY && !here) return setTimeout(() => win && win.tab === "y" && !yWindow() && close(), 0);
      seenY = here;
      drawBars();
    });
  } catch (e) {
    ctx.log.warn("hub:render not found: the address bar follows Y every few seconds only");
  }

  // ------------------------------------------------------------------ keys and controller

  /** a window of its own over everything is up (the awards ceremony): the browser does not open over it */
  const modalUp = () => (ctx.focus.modals || []).some((/** @type {Element} */ x) => x.isConnected);
  const nested = () => {
    const top = overlays().top();
    return !!top && (!win || top !== win.el);
  };
  RLC.ui.onAction(
    (/** @type {string} */ action, /** @type {string} */ source, /** @type {any} */ more) => {
      // a stream that is watched has some keys of its own (Tab: the scoreboard), before the browser and the side panel
      const watching = win && win.tab === "twitch" && !nested() && ctx.plugins.get("stream-watch");
      if (watching && watching.action(action, source, more)) return true;
      if (action === "browser") {
        if (ctx.settings.get("shortcut") !== false && inCareer() && !nested() && !RLC.shell.pickerOpen && !RLC.shell.sideOpen && (win || !modalUp())) toggle();
        return true;
      }
      if (!win || nested() || RLC.shell.pickerOpen || RLC.shell.sideOpen) return false;
      if (action === "quick") return true; // the quick list would open unseen behind the browser
      // the tabs: L1/R1, on the keyboard 1/3 and Q/E; while Y is open Q/E are its own (For you / Following)
      const turn = action === "prev" || action === "next" ? (win.parked && source === "keyboard" ? 0 : action === "next" ? 1 : -1) : source === "keyboard" ? (action === "nextTab" ? 1 : action === "prevTab" ? -1 : 0) : 0;
      if (turn) {
        const list = sites().filter((x) => x.id !== "y" || win.tab === "y" || yWindow() || !gameWindow());
        const i = list.findIndex((x) => x.id === win.tab);
        open(list[(i + turn + list.length) % list.length].id);
        return true;
      }
      if (win.parked) return false; // Y hears the rest itself, its way out too
      if (action === "back") {
        if (!step(-1)) close();
        return true;
      }
      const site = tabNow(win.tab).site;
      if (site && site.action && site.action(action)) return true;
      // the core moves the selection; no page behind the browser hears a button
      return "core";
    },
    { first: true }
  );
  let alt = false;
  window.addEventListener("keydown", (e) => {
    if (e.key === "Alt") alt = true;
    else if (e.code === "KeyB" && (e.altKey || alt) && !e.ctrlKey && !e.repeat && ctx.settings.get("shortcut") !== false && inCareer() && !nested() && (win || !modalUp())) {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle();
    }
  }, true);
  window.addEventListener("keyup", (e) => e.key === "Alt" && (alt = false), true);
  window.addEventListener("blur", () => (alt = false));

  // another career: nothing of the last one stays in the tabs
  ctx.events.on("game:career-loaded", () => {
    close();
    for (const x of tabs.values()) (x.leave && x.leave(), x.el.remove());
    tabs.clear();
  });
  ctx.events.on("core:language", () => (strip.dataset.sig = bar.dataset.sig = ""));

  // ------------------------------------------------------------------ one place for all of it

  const shell = RLC.shell;
  const moved = (id) => inCareer() && Object.prototype.hasOwnProperty.call(MOVED, id) && tabThere(id);
  const listed = shell.tabsOf;
  shell.tabsOf = function (/** @type {any} */ s) {
    const list = listed.call(this, s);
    return list.some((/** @type {any} */ x) => moved(x.id)) ? list.filter((/** @type {any} */ x) => !moved(x.id)) : list;
  };
  const chosen = shell.select;
  shell.select = function (/** @type {string} */ id) {
    if (!moved(id)) return chosen.call(this, id);
    // Y has just closed by its own way out (Esc), and the page under it is asked for again (shell.setOverlay): that page is
    // the browser, which opened anew with every Esc. It closes too
    if (win && win.tab === "y" && seenY && !yWindow()) return close();
    const [tab, page] = MOVED[id]();
    if (!win && gameWindow()) return void setTimeout(() => open(tab, page || null), 60);
    open(tab, page || null);
  };
  const redrawn = shell.refresh;
  if (typeof redrawn === "function") shell.refresh = function (/** @type {any[]} */ ...a) {
    const r = redrawn.apply(this, a);
    if (win && guests.size) guest.again();
    return r;
  };
  ctx.events.on("creator-hub:open", (/** @type {any} */ e) => setTimeout(() => open("youtube", e && e.page === "pr" ? "pr" : null), 30));

  // ------------------------------------------------------------------ the ways in

  ctx.ui.addTab({
    id: "browser.open", section: "career", order: 45, title: L("Browser", "Browser"), subtitle: L("Y, YouTube, Twitch, BoosTok und Discord", "Y, YouTube, Twitch, BoosTok and Discord"),
    action: true, badge: () => total(), isActive: () => false, remember: false, visible: () => inCareer(), activate: () => open(),
  });
  ctx.ui.addHeaderItem({
    id: "browser.open", order: 60,
    render: () => {
      if (!inCareer()) return null;
      const n = total();
      return h("button", { class: ingame ? "ig-ib rlc-no-focus" : "bb-head", tabindex: "-1", title: "Browser (B)", "aria-label": "Browser", onclick: () => open() }, ctx.icon("globe", ingame ? 22 : 18), n ? h("em", null, n > 99 ? "99+" : String(n)) : null);
    },
  });
  RLC.browser = { open, close, toggle, isOpen: () => !!win, unread: total };
};
