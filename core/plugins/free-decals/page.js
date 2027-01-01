"use strict";

/**
 * One description of a page, drawn by the menu (both designs) and by the classic menu.
 *   spec(v) -> [{ id, title, badge?, left: [card], right: [card] }]
 *   card: { title?, big?: [{ label, value }], lines?: [string | { text, tone }], node?, rows?: [{ key, icon?, title, sub, side, run, off }] }
 * (plugins/own-server and plugins/rl-boom have the same file: a plugin only reads its own files)
 */
function page(ctx, o) {
  const { h } = ctx.dom;
  const cls = (tone) => (tone === "bad" ? "g-down" : tone === "good" ? "g-up" : tone === "dim" ? "dim" : "");
  const lineOf = (x) => (x && x.text !== undefined ? x : { text: x, tone: "" });

  ctx.ui.addTab({ ...o.tab, render: classic });
  ctx.ingame.page(o.tab.id, (ui) => {
    const card = (c, first, p) => [
      c.big || c.lines || c.node
        ? ui.panel(c.title || null, c.big ? ui.big(c.big) : null, c.node ? c.node() : null, ...(c.lines || []).map(lineOf).map((x) => ui.line(x.text, cls(x.tone))))
        : c.title ? h("div", { class: "g-hd" }, ctx.t(c.title)) : null,
      c.rows && c.rows.length
        ? h("div", { class: "g-cards g-rows" }, c.rows.map((r, i) => ui.row({ key: `${ctx.id || "p"}/${r.key}`, i, first: first && i === 0, art: r.icon ? ctx.icon(r.icon, 28) : null, title: r.title, sub: r.sub, side: r.side, off: r.off, run: r.run ? () => p.do(r.run) : null })))
        : null,
    ];
    const column = (cards, first, p, key) => {
      let open = first;
      const nodes = cards.filter(Boolean).flatMap((c) => {
        const n = card(c, open && !!(c.rows && c.rows.length), p);
        if (c.rows && c.rows.length) open = false;
        return n;
      });
      return [ui.scroll(key, ...nodes.filter(Boolean))];
    };
    return {
      title: o.tab.title,
      load: o.load,
      sub: (v) => (v ? o.sub(v) : ""),
      parts: (v) => (v ? o.spec(v).map((p) => ({ id: p.id, title: p.title, badge: p.badge || null })) : []),
      view: (v, part, p) => {
        const list = v ? o.spec(v) : [];
        const at = list.find((x) => x.id === part) || list[0];
        if (!at) return { left: { nodes: [ui.empty("info", o.none, "")] } };
        return { left: { nodes: column(at.left, true, p, `${o.tab.id}/l/${at.id}`) }, right: { nodes: column(at.right || [], false, p, `${o.tab.id}/r/${at.id}`) } };
      },
    };
  });
  if (o.css) ctx.ingame.addStyle(o.css);

  let now = "";
  function classic(el) {
    const kit = ctx.ui.kit;
    const root = h("div", { class: "pg-old" });
    el.append(root);
    let busy = false;
    const run = (f) => async () => {
      if (busy) return;
      busy = true;
      try {
        await f();
      } catch (e) {
        ctx.ui.toast(e.message, "error");
      }
      busy = false;
      draw();
    };
    const card = (c) =>
      kit.card({
        title: c.title || " ",
        body: [
          c.big ? h("div", { class: "pg-big" }, c.big.map((b) => h("div", null, h("b", null, b.value), h("small", null, ctx.t(b.label))))) : null,
          c.node ? c.node() : null,
          ...(c.lines || []).map(lineOf).map((x) => h("p", { class: x.tone || "" }, ctx.t(x.text))),
          ...(c.rows || []).map((r) => kit.row({ title: r.title, text: r.sub, right: r.side || null, key: `${ctx.id || "p"}/old/${r.key}`, onClick: r.run && !r.off ? run(r.run) : undefined })),
        ].filter(Boolean),
      });
    async function draw() {
      const v = await o.load().catch((e) => (ctx.log.warn("page:", e), null));
      if (!root.isConnected) return;
      const list = v ? o.spec(v) : [];
      if (!list.length) return void root.replaceChildren(kit.empty({ size: "inline", text: o.none }));
      const at = list.find((x) => x.id === now) || list[0];
      const nodes = [
        h("style", null, OLD + (o.css || "")),
        list.length > 1 ? kit.pills({ key: `${ctx.id || "p"}/part`, value: at.id, items: list.map((x) => ({ id: x.id, title: x.title })), onSelect: (id) => ((now = id), draw()) }) : null,
        h("div", { class: "pg-two" }, h("div", null, at.left.filter(Boolean).map(card)), h("div", null, (at.right || []).filter(Boolean).map(card))),
      ].filter(Boolean);
      const put = () => root.replaceChildren(...nodes);
      if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
      else put();
    }
    draw();
  }
  const OLD = ".pg-old { display: grid; gap: 16px; justify-items: start; } .pg-two { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 20px; width: 100%; } .pg-two > div { display: grid; gap: 16px; align-content: start; } .pg-old p { margin: 6px 0; line-height: 1.5; } .pg-old .bad { color: #ff9a94; } .pg-old .good { color: #7fdca4; } .pg-old .dim { color: rgba(255, 255, 255, .66); } .pg-big { display: flex; gap: 28px; margin-bottom: 8px; } .pg-big b { display: block; font-size: 26px; } .pg-big small { opacity: .7; }\n";
}

module.exports = { page };
if (typeof ctx === "object" && ctx) ctx.pageKit = module.exports;
