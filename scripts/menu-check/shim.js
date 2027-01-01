/* In front of the page of scripts/menu-check.js: what Electron gives it, over HTTP. */
(() => {
  // no 3D: without a graphics card the cars would be drawn by the processor, with every core it has
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    return /webgl|webgpu/i.test(kind) ? null : context.call(this, kind, ...a);
  };
  const subs = new Map();
  new EventSource("/events").onmessage = (m) => {
    const { ch, args } = JSON.parse(m.data);
    for (const f of subs.get(ch) || []) f({}, ...args);
  };
  const pack = (_k, v) => {
    if (!(v instanceof Uint8Array)) return v;
    let t = "";
    for (let i = 0; i < v.length; i += 32768) t += String.fromCharCode.apply(null, v.subarray(i, i + 32768));
    return { __b64: btoa(t) };
  };
  const open = (_k, v) => (v && v.__b64 != null ? Uint8Array.from(atob(v.__b64), (c) => c.charCodeAt(0)) : v);
  const post = async (url, what) => {
    const r = JSON.parse(await (await fetch(url, { method: "POST", body: JSON.stringify(what, pack) })).text(), open);
    if (r.error) throw new Error(r.error);
    return r.v;
  };
  /**
   * While the check presses buttons to find the pages behind them (walk.js), only what reads goes through: it would
   * sell the squad otherwise.
   */
  const READS = /^(get|view|list|info|state|profile|history|find|search|show|look|read|load|page|open|detail|preview|status|options|log\.)|(View|Info|List|Page|Detail|Options|State|History|Svgs|Fits)$|\.(list|state|get|describe)$|^(club|player|team|season|table|board|standing|match|event|move|picture|thumb|guide|thread|title|gift|pro)s?$|^(matches|setup|overview|summary|catalog|setupCode|drill-ready|freeplay-map|shot)$/;
  window.__held = [];
  const held = (ch, a) => {
    if (!window.__look) return false;
    const name = ch === "rlccore:invoke" ? a[0].action : ch;
    if (READS.test(name)) return false;
    window.__held.push(ch === "rlccore:invoke" ? a[0].target + "/" + name : name);
    return true;
  };
  const ipcRenderer = {
    invoke: (ch, ...a) => (held(ch, a) ? new Promise((_, no) => setTimeout(() => no(new Error("menu-check: only looking")), 150)) : post("/ipc", { ch, a })),
    send: (ch, ...a) => void (held(ch, a) || post("/ipc-send", { ch, a })),
    sendSync: (ch, ...a) => {
      const x = new XMLHttpRequest();
      x.open("POST", "/ipc-sync", false);
      x.send(JSON.stringify({ ch, a }));
      return JSON.parse(x.responseText).v;
    },
    on: (ch, f) => void (subs.get(ch) || subs.set(ch, new Set()).get(ch)).add(f),
    once: (ch, f) => ipcRenderer.on(ch, f),
    removeListener: (ch, f) => void (subs.get(ch) || new Set()).delete(f),
    removeAllListeners() {},
  };
  const styles = new Map();
  const webFrame = {
    insertCSS: (css) => {
      const s = document.createElement("style");
      s.textContent = css;
      (document.head || document.documentElement).append(s);
      styles.set(String(styles.size + 1), s);
      return String(styles.size);
    },
    removeInsertedCSS: (k) => styles.has(k) && styles.get(k).remove(),
  };
  const electron = { contextBridge: { exposeInMainWorld: (n, v) => (window[n] = v) }, ipcRenderer, webFrame, webUtils: { getPathForFile: () => "" } };
  const require = (n) => (n === "electron" ? electron : {});
  const process = { platform: "win32", argv: [], env: {}, versions: { electron: "33" } };
  window.confirm = () => true;
  window.alert = () => {};
  const q = new URLSearchParams(location.search);
  if (q.get("ingame")) document.documentElement.classList.add("rlc-ingame");
  if (q.get("place") === "window") document.documentElement.classList.add("rlc-window");
  /*PRELOADS*/
})();
