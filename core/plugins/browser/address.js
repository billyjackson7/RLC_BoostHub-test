"use strict";

/**
 * The browser's addresses and its way back. Pure (tested in test/browser.test.js): what stands in the address bar for
 * a page, what a typed address means, and the back/forward list every tab has of its own.
 */

/** the tabs in their order, with the hosts they answer to */
const TABS = [
  { id: "y", name: "Y", host: "y.boost", hosts: ["y.boost", "y.com", "y", "x.com", "twitter.com"] },
  { id: "youtube", name: "YouTube", host: "yt.boost", hosts: ["yt.boost", "youtube.com", "youtube", "yt", "youtu.be"] },
  { id: "twitch", name: "Twitch", host: "twitch.tv", hosts: ["twitch.tv", "twitch", "tw"] },
  { id: "boostok", name: "BoosTok", host: "boostok.app", hosts: ["boostok.app", "boostok", "tiktok.com", "tiktok"] },
  { id: "studio", name: "Studio", host: "studio.boost", hosts: ["studio.boost", "studio"] },
  { id: "wiki", name: "Wiki", host: "wiki.boost", hosts: ["wiki.boost", "wiki"] },
  { id: "boostcord", name: "Discord", host: "discord.com", hosts: ["discord.com", "discord", "discord.gg", "boostcord.app", "boostcord"] },
];
const tabOf = (/** @type {string} */ id) => TABS.find((t) => t.id === id) || TABS[0];
const slug = (/** @type {any} */ x) =>
  String(x == null ? "" : x)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

/** the address of a page: { tab, page, params } @param {any} at @param {{ handle?: string }} [me] */
function urlOf(at, me = {}) {
  const t = tabOf(at && at.tab);
  const p = (at && at.params) || {};
  const page = (at && at.page) || "";
  const handle = slug(me.handle).replace(/-/g, "") || "me";
  if (t.id === "y") return `${t.host}/${page || "home"}`;
  if (t.id === "youtube") {
    if (page === "video") return `${t.host}/watch?v=${p.id}`;
    if (page === "watch") return `${t.host}/watch?v=${p.id}`;
    if (page === "ranking") return `${t.host}/channels`;
    if (page === "subs") return `${t.host}/feed/subscriptions`;
    if (page === "upload" || page === "collab" || page === "pr") return `${t.host}/${page}`;
    return page === "me" ? `${t.host}/@${handle}` : `${t.host}/`;
  }
  if (t.id === "twitch") return `${t.host}/${page === "stream" ? "live" : page === "golive" ? "golive" : page === "ranking" ? "directory" : page === "subs" ? "following" : page === "me" ? handle : page === "watch" ? slug(p.name || p.id).replace(/-/g, "") : ""}`;
  if (t.id === "boostok") return `${t.host}/${page || "foryou"}`;
  if (t.id === "wiki") return `${t.host}/${page}`;
  if (t.id === "studio") return `${t.host}/${page || "scenes"}`;
  return page === "dm" ? `${t.host}/channels/${p.group || "all"}/${slug(p.name) || p.key}` : `${t.host}/channels${page && page !== "all" ? "/" + page : ""}`;
}

/** what a typed address or words mean: { tab, page?, params?, find? }; null for nothing @param {string} text @param {string} here the tab that is open */
function parse(text, here) {
  const raw = String(text || "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  if (!raw) return null;
  const cut = raw.search(/[/?\s]/);
  const host = (cut < 0 ? raw : raw.slice(0, cut)).toLowerCase();
  const tab = TABS.find((t) => t.hosts.includes(host));
  if (!tab) return { tab: here, find: raw };
  const rest = cut < 0 ? "" : raw.slice(cut + (raw[cut] === "/" ? 1 : 0)).trim();
  const path = rest.replace(/\/+$/, "");
  if (!path) return { tab: tab.id, page: "" };
  if (tab.id === "y") return { tab: "y", page: /^(home|notifications|profile)$/i.test(path) ? path.toLowerCase() : "", ...(/^(home|notifications|profile)$/i.test(path) ? null : { find: path }) };
  if (tab.id === "youtube") {
    const v = /^watch\?v=(\d+)$/i.exec(path);
    if (v) return { tab: tab.id, page: "video", params: { id: Number(v[1]) } };
    const w = /^watch\?v=(\S+)$/i.exec(path);
    if (w) return { tab: tab.id, page: "watch", params: { id: w[1] } };
    if (/^feed\/subscriptions$/i.test(path)) return { tab: tab.id, page: "subs" };
    if (/^(upload|collab|pr)$/i.test(path)) return { tab: tab.id, page: path.toLowerCase() };
    if (/^channels$/i.test(path)) return { tab: tab.id, page: "ranking" };
    return path.startsWith("@") ? { tab: tab.id, page: "me" } : { tab: tab.id, find: path };
  }
  if (tab.id === "twitch") return { tab: tab.id, page: /^live$/i.test(path) ? "stream" : /^golive$/i.test(path) ? "golive" : /^directory$/i.test(path) ? "ranking" : /^following$/i.test(path) ? "subs" : "me" };
  if (tab.id === "wiki") return { tab: tab.id, page: path };
  if (tab.id === "boostok" || tab.id === "studio") return { tab: tab.id, page: /^[a-z]+$/i.test(path) && !/^(foryou|scenes)$/i.test(path) ? path.toLowerCase() : "" };
  const m = /^channels(?:\/([^/]+))?(?:\/(.+))?$/i.exec(path);
  if (!m) return { tab: tab.id, find: path };
  return m[2] ? { tab: tab.id, page: m[1], find: m[2].replace(/-/g, " ") } : { tab: tab.id, page: (m[1] || "").toLowerCase() };
}

/** back and forward of one tab @param {any} first the page it begins on */
function trail(first) {
  let list = [first];
  let at = 0;
  const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify([a.page || "", a.params || {}]) === JSON.stringify([b.page || "", b.params || {}]);
  return {
    now: () => list[at],
    /** a new page: what lay ahead is gone; the same page again is no step */
    go(/** @type {any} */ to) {
      if (same(list[at], to)) return false;
      list = [...list.slice(0, at + 1), to].slice(-40);
      at = list.length - 1;
      return true;
    },
    /** the page became another one by itself (a stream that ended): no step back to what is gone */
    put: (/** @type {any} */ to) => void (list[at] = to),
    canBack: () => at > 0,
    canForward: () => at < list.length - 1,
    back: () => (at > 0 ? list[--at] : null),
    forward: () => (at < list.length - 1 ? list[++at] : null),
  };
}

module.exports = { TABS, tabOf, urlOf, parse, trail, slug };

if (typeof ctx === "object" && ctx) ctx.browserAddress = module.exports; // for ui.js, in the window
