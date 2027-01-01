"use strict";

/**
 * The World editor's worlds as files: a copy of one, and one put back to how it began. Both for every year a world can
 * have (the game's own, and the recorded seasons of the plugin "historical"). The files, their check and the list are
 * the game's (main worlds(), worldRules); careers started from a world never change with it.
 */

const GONE = { de: "Diese Welt gibt es nicht mehr.", en: "That world is gone." };

/** "My world" -> "My world 2", "My world 2" -> "My world 3", never a name that is there @param {string} name @param {string[]} taken */
function nextName(name, taken) {
  const m = /^(.*\S) (\d{1,3})$/.exec(name);
  const stem = (m ? m[1] : name).slice(0, 36);
  const all = new Set(taken.map((x) => String(x).toLowerCase()));
  for (let n = m ? Number(m[2]) + 1 : 2; ; n++) if (!all.has(`${stem} ${n}`.toLowerCase())) return `${stem} ${n}`;
}

/** is anything in a world different from how it began @param {any} w */
const changed = (w) => !!w && (["teams", "rosters", "attributes", "overall"].some((k) => w[k] && Object.keys(w[k]).length) || (w.players || []).length > 0);

module.exports = function worlds(ctx) {
  const store = () => ctx.game.get("main", "worlds")();
  ctx.actions.register("world.copy", (q) => {
    const s = store();
    const w = s.read(String((q && q.id) || ""));
    if (!w) return { ok: false, message: GONE };
    const name = nextName(String(w.name || ""), s.list().map((/** @type {any} */ x) => x.name));
    const id = s.newId(name);
    s.write(id, { ...w, name });
    return { ok: true, id, name, worlds: s.list() };
  });
  ctx.actions.register("world.reset", (q) => {
    const s = store();
    const id = String((q && q.id) || "");
    const w = s.read(id);
    if (!w) return { ok: false, message: GONE };
    s.write(id, ctx.game.get("main", "worldRules").blankWorld(w.name, w.rosterYear));
    return { ok: true, id, worlds: s.list() };
  });
};
module.exports.nextName = nextName;
module.exports.changed = changed;
