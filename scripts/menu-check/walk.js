/*
 * In the page of scripts/menu-check.js: goes through every screen of the menu, one stop after the other, and measures it.
 * __walk.start() -> how many doors there are; __walk.next() -> the next stop ({ key }) or null; __walk.measure() -> what is
 * wrong with what stands there now. All numbers are points of the 1080 high picture.
 */
(() => {
  const ig = () => RLC.plugins.get("ingame").ctx.ig;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // nobody sees the picture: a frame is over as soon as the page has done its work, not 60 times a second
  window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 8);
  window.cancelAnimationFrame = (n) => clearTimeout(n);
  const frames = (n = 2) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
  const plain = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const quiet = (f) => { try { return f(); } catch (e) { return undefined; } };

  // ------------------------------------------------------------------ measuring

  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const scrolls = (cs) => /auto|scroll/.test(cs.overflowY);
  /** the box an element is cut by: its nearest parent that hides or scrolls */
  function windowOf(e, root) {
    let box = { left: -1e6, top: -1e6, right: 1e6, bottom: 1e6 };
    for (let p = e.parentElement; p && p !== root.parentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      const r = p.getBoundingClientRect();
      box = { left: Math.max(box.left, r.left), top: Math.max(box.top, r.top), right: Math.min(box.right, r.right), bottom: Math.min(box.bottom, r.bottom) };
    }
    return box;
  }
  const ROWS = ".g-row, .g-card, .g-tr, .g-th, .g-panel, .ig-tile, .g-box, .g-btn2, .g-kv > div, .g-line, button, p, h2, h3, b";
  const soft = (cs) => /gradient/.test(cs.maskImage || cs.webkitMaskImage || "");
  const label = (e) => plain(e.textContent).slice(0, 46);

  /** is it still the page that is meant? else it is opened again @returns {Promise<boolean>} */
  async function here() {
    const g = ig();
    if (!goal[0] || goal[0] === "dialog" || g.state.front === goal[0]) return true;
    const p = (g.screens.get(goal[0]) || {}).page;
    if (goal[2]) return false; // (a page inside a page: seen in another career)
    await open(goal[0], goal[1]);
    if (p && goal[1] && p.part !== goal[1]) (p.part = goal[1]), p.draw(), await frames(2);
    return g.state.front === goal[0];
  }
  function measure() {
    quiet(() => ig().roomNow && ig().roomNow()); // (drawn again a moment ago: as it will be on the screen)
    const top = RLC.shell.overlays && RLC.shell.overlays.open && RLC.shell.overlays.top();
    const root = goal[0] === "dialog" && top ? top : ig().state.el;
    const out = { scroll: [], cut: [], dots: [], lost: [], under: [], empty: [], twice: [], small: [], broken: [], focus: [] };
    if (!root || !root.isConnected) return { ...out, empty: ["no screen"] };
    const W = innerWidth, H = innerHeight;
    const dated = /over\.(log|packs)/.test(root.dataset.screen || ""); // (versions have their day as part of their name)
    const all = [...root.querySelectorAll("*")];
    const bar = [...root.querySelectorAll(".g-bar")].filter(shown).map((e) => ({ e, r: e.getBoundingClientRect() }));
    const hints = document.querySelector(".ig-hints");
    if (hints && shown(hints)) bar.push({ e: hints, r: hints.getBoundingClientRect() });
    for (const e of all) {
      if (!shown(e) || e.closest("svg") && e.tagName !== "svg") continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      const r = e.getBoundingClientRect();
      // what scrolls
      const over = e.scrollHeight - e.clientHeight;
      if (over > 1 && scrolls(cs) && !e.matches(".cr-talk, .pl-chat") && !/^(TEXTAREA|INPUT|SELECT)$/.test(e.tagName)) {
        const inside = [...e.querySelectorAll(ROWS)].filter(shown);
        const low = inside.filter((x) => { const q = x.getBoundingClientRect(); return q.top < r.bottom - 3 && q.bottom > r.bottom + 3 && !/^(B|P|H2|H3)$/.test(x.tagName) | (q.top < r.bottom - 3 && q.bottom > r.bottom + 3 && q.height < 60); });
        const last = low.sort((a, b) => a.getBoundingClientRect().height - b.getBoundingClientRect().height)[0];
        out.scroll.push({ id: e.getAttribute("data-scroll") || e.className.split(" ").slice(0, 3).join("."), over: Math.round(over), high: e.clientHeight, cut: last && !soft(cs) ? label(last) || "a row" : "" });
      } else if (over > 3 && cs.overflowY === "hidden" && cs.display !== "inline" && e.clientHeight > 0 && plain(e.textContent)) {
        // cut off for good: nothing scrolls it
        const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== "none";
        const low = [...e.querySelectorAll("*")].some((x) => x.childNodes.length && [...x.childNodes].some((n) => n.nodeType === 3 && plain(n.textContent)) && x.getBoundingClientRect().bottom > r.bottom + 4);
        if (clamp) out.dots.push(label(e));
        else if (low) out.lost.push(`${e.className || e.tagName}: ${label(e)}`);
      }
      if (/^BUTTON$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2 && cs.overflowX === "visible" && [...e.querySelectorAll("*")].some((x) => x.getBoundingClientRect().right > r.right + 2 && getComputedStyle(x).position !== "absolute")) out.lost.push("wider than its button: " + label(e));
      // text
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && plain(n.textContent));
      if (!own) continue;
      const win = windowOf(e, root);
      const seen = r.bottom > win.top + 2 && r.top < win.bottom - 2 && r.right > win.left + 2 && r.left < win.right - 2;
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && cs.overflowX !== "visible") out.dots.push(plain(e.textContent).slice(0, 90));
      if (!seen) continue;
      const t = { left: Math.max(r.left, win.left), top: Math.max(r.top, win.top), right: Math.min(r.right, win.right), bottom: Math.min(r.bottom, win.bottom) };
      if (t.right > W + 1 || t.left < -1 || t.bottom > H + 1 || t.top < -1) out.lost.push("out of the picture: " + label(e));
      for (const b of bar) if (!b.e.contains(e) && t.bottom > b.r.top + 3 && t.top < b.r.bottom - 3 && t.right > b.r.left + 3 && t.left < b.r.right - 3) out.under.push(label(e));
      if (parseFloat(cs.fontSize) < 15.9 && !e.closest(".ig-key, .ig-crest, .ig-hints, .ig-seg em, svg, canvas")) out.small.push(`${Math.round(parseFloat(cs.fontSize) * 10) / 10}px ${label(e)}`);
      if (/undefined|(?<!zu )\bnull\b|\bNaN\b|\[object|\$\{/.test(e.textContent) || (!dated && /\b\d{4}-\d\d-\d\d\b/.test(e.textContent))) out.broken.push(label(e));
    }
    // what is selected stands whole, never in the edge that fades
    const on = document.activeElement && root.contains(document.activeElement) ? document.activeElement : null;
    const box = on && on.closest(".g-scroll, .g-fit");
    if (box && box.scrollHeight > box.clientHeight + 3) {
      const a = on.getBoundingClientRect(), b = box.getBoundingClientRect();
      const top = b.top + (box.scrollTop > 3 ? 20 : -2), low = b.bottom - (box.scrollTop + box.clientHeight < box.scrollHeight - 3 ? 20 : -2);
      if (a.height < b.height - 60 && (a.top < top || a.bottom > low)) out.focus.push(`${label(on)} (${Math.round(a.top - top)} / ${Math.round(low - a.bottom)})`);
    }
    // empty places, and the same title twice
    // (one side may have nothing to say, a page may not)
    const says = (e) => plain(e.textContent) || e.querySelector("img, canvas, svg, video, [style*=background]");
    const sides = [...root.querySelectorAll(":scope > :is(.g-left, .g-right, .g-full, .ig-list)")];
    if ((root.dataset.screen || "").startsWith("tab/") && !sides.some(says)) out.empty.push("nothing on the page");
    for (const e of root.querySelectorAll(".ig-list")) if (!says(e)) out.empty.push("an empty list");
    for (const e of root.querySelectorAll(".g-panel")) if (!says(e)) out.empty.push("an empty panel");
    const h1 = root.querySelector(".g-head h1");
    const heads = [h1, root.querySelector(".g-head p"), ...root.querySelectorAll(".g-sec, .g-k, .ig-seg .on")].filter(Boolean).map((e) => ({ e, s: plain(e.textContent).toLowerCase() })).filter((x) => x.s);
    for (let i = 0; i < heads.length; i++) for (let j = i + 1; j < heads.length; j++) if (heads[i].s === heads[j].s && !heads[j].e.matches(".on") ) out.twice.push(plain(heads[i].e.textContent));
    const l = root.querySelector(".g-left"), g = root.querySelector(".g-right");
    if (l && g && l.getBoundingClientRect().right > g.getBoundingClientRect().left + 1) out.under.push("the left side lies on the right one");
    for (const k of Object.keys(out)) if (k !== "scroll") out[k] = [...new Set(out[k])].slice(0, 12);
    return out;
  }

  // ------------------------------------------------------------------ walking

  const pageOf = () => (ig().screens.get(ig().state.front) || {}).page;
  async function settle(ms = 5000) {
    window.__at = ["settle", ig().state.front];
    await frames(1);
    const end = Date.now() + ms;
    for (;;) {
      const p = pageOf();
      if (!p || (!p.busy && (p.v != null || p.err))) break;
      if (Date.now() > end) break;
      await wait(15);
    }
    quiet(() => ig().sync());
    const el = ig().state.el;
    if (el) el.classList.remove("in");
    document.querySelectorAll(".ig-screen.out").forEach((x) => x.remove());
    await frames(2);
    // (a page inside a page asks for its data by itself)
    for (let i = 0; i < 40 && ig().state.el && ig().state.front.startsWith("tab/") && !plain([...ig().state.el.querySelectorAll(":scope > :is(.g-left, .g-right, .g-full)")].map((e) => e.textContent).join("")); i++) await wait(50);
  }
  const shut = () => {
    const o = RLC.shell.overlays;
    for (let i = 0; i < 6 && o && o.open; i++) {
      const top = o.top && o.top();
      if (top && typeof top.close === "function") quiet(() => top.close());
      else quiet(() => o.back());
    }
    if (RLC.shell.pickerOpen || RLC.shell.sideOpen) quiet(() => RLC.shell.closeMenu());
    for (const s of ["#modal-root", "#office-root"]) { const e = document.querySelector(s); if (e && e.firstElementChild) e.replaceChildren(); }
  };
  /** how long it takes to draw the page again, laid out and all: it happens every few seconds (the middle one of five) */
  function cost() {
    const all = [0, 0, 0, 0, 0].map(() => {
      const from = performance.now();
      ig().redraw();
      if (ig().roomNow) ig().roomNow();
      ig().state.el.getBoundingClientRect(), ig().state.el.scrollHeight;
      return performance.now() - from;
    });
    return Math.round(all.sort((a, b) => a - b)[2] * 10) / 10;
  }
  /** a list that was scrolled stays where it is when the page is drawn again (that happens every few seconds) */
  async function jumps() {
    const at = (/** @type {string} */ id) => ig().state.el && ig().state.el.querySelector(`[data-scroll="${CSS.escape(id)}"]`);
    const out = [];
    const ids = [...((ig().state.el && ig().state.el.querySelectorAll("[data-scroll]")) || [])].filter((x) => x.scrollHeight > x.clientHeight + 130 && !x.matches(".cr-talk")).map((x) => x.getAttribute("data-scroll"));
    // (the selection is picked up a moment after a page or a part was opened, and the list goes to it)
    const held = () => { const e = RLC.plugins.get("ingame").ctx.focus.current; return e && e.isConnected && ig().state.el.contains(e); };
    for (let i = 0; i < 20 && ids.length && !held(); i++) await wait(50);
    if (ids.length) await wait(120);
    for (const id of ids.slice(0, 2)) {
      ig().redraw(); // (a list may go to its own line once)
      await frames(2);
      if (!at(id)) continue;
      const start = at(id).scrollTop;
      at(id).scrollTop = 120;
      const was = at(id).scrollTop;
      ig().redraw();
      await frames(2);
      const now = at(id) ? at(id).scrollTop : -1;
      if (Math.abs(now - was) > 4) out.push(`${id}: from ${was} to ${Math.round(now)}`);
      if (at(id)) at(id).scrollTop = start;
    }
    return out;
  }
  const ROWS_MAX = 7;
  const kindOf = (key) => key.replace(/[^/]*$/, "").replace(/\d+/g, "#") || key;

  /** what is behind the buttons of a page: every kind once (a player, a club, a cup) */
  async function* inside(name, depth, been) {
    const at = ig().state.front;
    const p = pageOf();
    const el = ig().state.el;
    if (!p || !el) return;
    const list = [...el.querySelectorAll(":is(.g-left, .g-right, .g-full, .g-bar) button[data-focus-key]:not(:disabled)")].filter((b) => !b.closest(".ig-seg"));
    const kinds = new Map();
    for (const b of list) {
      const k = b.dataset.focusKey;
      const kind = kindOf(k) + (b.classList.contains("g-row") || b.classList.contains("g-tr") || b.classList.contains("ig-tile") ? "" : k);
      if (!kinds.has(kind)) kinds.set(kind, []);
      kinds.get(kind).push(k);
    }
    const keys = [...kinds.values()].flatMap((x) => (x.length > 1 ? [x[0], x[x.length - 1]] : x));
    const part = p.part, sub = p.sub;
    for (const k of keys) {
      const b = ig().state.el && ig().state.el.querySelector(`[data-focus-key="${CSS.escape(k)}"]`);
      if (!b) continue;
      yield { key: `${name} pressing ${k}`, skip: "." }; // (a button that leads nowhere is named by its time limit)
      window.__look = true;
      quiet(() => RLC.focus && RLC.focus.mark && RLC.focus.mark(b, true, true));
      quiet(() => b.click());
      await wait(25);
      window.__look = false;
      window.__at = ["after", k, ig().state.front];
      const now = pageOf();
      if (now && now.err) await quiet(() => now.load()); // (it asked while only looking was allowed)
      const away = ig().state.front !== at;
      const opened = !away && now === p && p.sub !== sub && p.sub;
      if (opened) {
        const s = p.sub;
        const what = typeof s === "object" ? String(s.kind || s.type || Object.keys(s)[0]) : String(s).replace(/[:/].*$/, "").replace(/\d+/g, "#");
        const id = `${at}|${part}|${what}`;
        if (!been.has(id)) {
          been.add(id);
          p.draw(); // (what it asked for a moment ago was held back)
          await settle();
          goal = [at, part, 1];
          yield { key: `${name} > ${what}` };
          goal = [at, part];
          if (depth < 2) yield* inside(`${name} > ${what}`, depth + 1, been);
        }
      }
      shut();
      if (away || pageOf() !== p) await open(at, part);
      if (p.sub !== sub || p.part !== part) {
        p.sub = sub;
        p.part = part;
        p.draw();
      }
      await frames(1);
    }
  }
  async function open(front, part) {
    const g = ig();
    if (front.startsWith("home/")) {
      if (g.over) g.leaveOver();
      g.home(front.slice(5));
    } else if (front.startsWith("tab/over.")) {
      if (g.state.front !== front) { const p = g.screens.get(front).page; p ? p.show() : g.showOver(front); }
    } else {
      if (g.over) g.leaveOver();
      g.openPage(front.slice(4), part || "", true);
    }
    await settle();
  }

  /** the rows of a list, one after the other: the panel on the right is another one for each */
  async function* rows(name) {
    const el = ig().state.el;
    if (!el || !el.querySelector(".g-detail")) return;
    const keys = [...el.querySelectorAll(".g-cards button[data-focus-key]")].filter((b) => !b.closest(".g-detail")).map((b) => b.dataset.focusKey);
    const some = keys.length <= ROWS_MAX ? keys.slice(1) : [...keys.slice(1, ROWS_MAX - 1), keys[keys.length >> 1], keys[keys.length - 1]];
    for (const k of some) {
      const b = ig().state.el && ig().state.el.querySelector(`[data-focus-key="${CSS.escape(k)}"]`);
      if (!b) continue;
      b.focus({ preventScroll: false });
      b.dispatchEvent(new FocusEvent("focus"));
      await frames(2);
      yield { key: name, row: k };
    }
  }

  async function* walk() {
    const g = ig();
    const been = new Set();
    const levels = ["root", "play", ...g.groups().map((x) => x.id).filter((x) => x !== "play"), "system", "sys-world", "sys-saves", "sys-look"];
    for (const l of window.__slice[0] ? [] : levels) {
      for (const level of [l, l + "+"]) {
        if (level.endsWith("+") && !(g.state.el && g.state.el.querySelector(`[data-focus-key$="${CSS.escape(level)}"]`))) continue;
        await open("home/" + level);
        goal = ["home/" + level, ""];
        if (g.state.front === "home/" + level) yield { key: "home/" + level };
      }
    }
    yield* dialogs();
    const tabs = [...new Set(g.groups(true).flatMap((x) => x.tabs.map((t) => t.id)))].filter((id) => !(RLC.shell.tabs.get(id) || {}).action);
    const over = [...g.screens.keys()].filter((id) => id.startsWith("tab/over."));
    let at_ = 0;
    for (const front of [...tabs.map((id) => "tab/" + id), ...over]) {
      if (window.__only && !window.__only.split(",").some((x) => front.includes(x))) continue;
      if (at_++ % window.__slice[1] !== window.__slice[0]) continue; // (several windows share the menu)
      const name = front.slice(4);
      if (name === "over.club" && !(g.clubOn && g.clubOn())) continue; // (a manager has no clubhouse)
      let why = null;
      await open(front).catch((e) => (why = e));
      const s = g.screens.get(front);
      if (g.state.front !== front) { yield { key: name, skip: why ? String(why.message) : s ? "did not open" : "no page of this menu" }; shut(); continue; }
      const p = s.page;
      const seg = () => [...((g.state.el && g.state.el.querySelectorAll(".ig-bar .ig-seg button")) || [])].map((b) => b);
      const n = Math.max(1, seg().length);
      for (let i = 0; i < n; i++) {
        // (a button that asked for something first leads away a good while after it was pressed)
        if (g.state.front !== front || (p && p.sub)) await open(front);
        if (i) {
          const b = seg()[i];
          if (!b) break;
          b.click();
          await settle();
        }
        const title = n > 1 && seg()[i] ? plain(seg()[i].textContent).replace(/ ?\d+$/, "") : "";
        const part = (p && p.part) || (n > 1 ? "#" + i : "");
        const at = name + (part ? "/" + part : "");
        goal = [front, part.startsWith("#") ? "" : part];
        yield { key: at, title, jumps: await jumps(), ms: quiet(cost) };
        yield* rows(at);
        if (window.__deep !== false) yield* inside(at, 1, been);
        if (p && p.part !== part && !part.startsWith("#")) { p.part = part; p.draw(); await frames(1); }
      }
      shut();
    }
  }

  let goal = ["", ""]; // the page that is looked at, and its part
  /** windows of our own that come up by themselves: opened the way the settings do it */
  const DIALOGS = [["setup", "extrasOpen"]];
  async function* dialogs() {
    for (const [plugin, action] of window.__slice[0] ? [] : DIALOGS) {
      await open("home/root");
      await RLC.invoke(plugin, action, {}).catch(() => null);
      for (let i = 0; i < 40 && !RLC.shell.overlays.open; i++) await wait(50);
      await wait(200);
      goal = ["dialog", ""];
      yield RLC.shell.overlays.open ? { key: `dialog/${plugin}.${action}` } : { key: `dialog/${plugin}.${action}`, skip: "did not open" };
      shut();
    }
  }
  let it = null;
  window.__walk = {
    async start() {
      sessionStorage.setItem("ig.started", "1");
      document.documentElement.classList.add("ig-still");
      if (RLC.shell.overlays) RLC.shell.overlays.notify = () => ({ close() {} });
      if (RLC.shell.toasts) RLC.shell.toasts.style.display = "none"; // (what a pressed button says would lie over the next page)
      for (let i = 0; i < 200 && !(window.RLC && RLC.plugins && RLC.plugins.get("ingame") && RLC.plugins.get("ingame").ctx.ig && RLC.plugins.get("ingame").ctx.ig.screens); i++) await wait(50);
      const g = ig();
      for (let i = 0; i < 100 && !(g.career() && g.state.front.startsWith("home/")); i++) {
        if (g.state.front === "title") g.start("keyboard");
        const skip = document.querySelector('#app [data-action="skip-bots"]');
        if (skip) skip.click();
        if (g.over) g.leaveOver(); // (what the menu asks at a first start)
        quiet(() => g.sync());
        (window.__t = window.__t || []).push([Math.round(performance.now()), g.state.front, !!g.career(), !!document.querySelector("#app .navrow"), plain((document.querySelector("#app") || {}).textContent).slice(0, 40)].join());
        await wait(60);
      }
      // the plugins' pages come one after the other: until no new one came for a while
      for (let was = "", same = 0, i = 0; same < 14 && i < 80; i++) {
        const now = [g.screens.size, ...g.groups(true).flatMap((x) => x.tabs.map((y) => y.id))].join();
        same = now === was ? same + 1 : 0;
        was = now;
        // (the first day opens with a film of the season; a player presses on)
        const on = [...document.querySelectorAll("#app button, #modal-root button, #office-root button")].find((b) => /^(On to season|Weiter zu Saison)|(^|\s)(Skip|Überspringen)$/i.test(plain(b.innerText)));
        if (on) on.click(), (same = 0);
        if (g.over) g.leaveOver();
        // (the hub's own screen is not drawn yet: its pages hang on it)
        if (!document.querySelector("#app .navrow") && i % 5 === 4) quiet(() => RLC.plugins.get("ingame").ctx.game.render()), (same = 0);
        await wait(150);
      }
      shut();
      it = walk();
      const c = g.career();
      return { t: [...new Set((window.__t || []).map((x) => x.replace(/^\d+/, (n) => Math.round(n / 1000))))], front: g.state.front, career: c ? `${c.mode} ${c.currentDate}` : "no career", pages: g.groups(true).flatMap((x) => x.tabs).length, says: JSON.stringify({ tabs: [...RLC.shell.tabs.keys()].length, hub: [...RLC.shell.tabs.keys()].filter((x) => x.startsWith("hub.")), app: plain((document.querySelector("#app") || {}).textContent).slice(0, 200), sections: RLC.shell.visibleSections().map((x) => x.id) }) };
    },
    async next() {
      const r = await it.next();
      return r.done ? null : r.value;
    },
    measure,
    here,
    frames,
    /** before a picture is taken: as it will be on the screen, and no notice over it */
    still() {
      quiet(() => ig().roomNow && ig().roomNow());
      const notes = RLC.shell.overlays && RLC.shell.overlays.notes;
      for (const x of [notes, notes && notes.el]) if (x && x.style) x.style.display = "none";
    },
  };
})();
