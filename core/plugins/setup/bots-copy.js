"use strict";

/**
 * The community bots of RL Career Hub, copied into BoostHub's own folder (about 2 GB in 35,000 files), when the player
 * said yes in the setup. In the background, a few files at a time, so everything else goes on. What is there already with
 * the same size is not copied again; the "ready" files the game asks for come last, so half a copy never counts as bots.
 * The note in the folder (installer\lib.js BOTS_TODO) says that it is not done: the next start goes on with it, and so
 * does a repair.
 */

const fs = require("fs");
const path = require("path");
const lib = require("../../../installer/lib");

const AT_ONCE = 6;

/** @param {{ userData: string, log?: any, onDone?: (r: { ok: boolean, why?: string, mb: number }) => void }} o */
function create({ userData, log = console, onDone = () => {} }) {
  const to = path.join(userData, "rlbot");
  const note = path.join(to, lib.BOTS_TODO);
  let run = null;

  const noted = () => {
    try {
      return String(JSON.parse(fs.readFileSync(note, "utf8")).from || "");
    } catch (e) {
      return "";
    }
  };
  async function list(from) {
    const out = [];
    const walk = async (rel) => {
      for (const ent of await fs.promises.readdir(path.join(from, rel), { withFileTypes: true })) {
        const r = rel ? path.join(rel, ent.name) : ent.name;
        if (lib.skipBots(r)) continue;
        if (ent.isDirectory()) await walk(r);
        else if (ent.isFile()) {
          const size = (await fs.promises.stat(path.join(from, r)).catch(() => ({ size: 0 }))).size;
          const had = await fs.promises.stat(path.join(to, r)).catch(() => null);
          out.push({ rel: r, size, there: !!had && had.size === size && !lib.isReady(r) });
        }
      }
    };
    await walk("");
    return out;
  }
  async function copy(from) {
    const all = await list(from);
    const total = all.reduce((a, f) => a + f.size, 0);
    const todo = all.filter((f) => !f.there);
    const need = todo.reduce((a, f) => a + f.size, 0);
    run.total = total;
    run.done = total - need;
    const disk = typeof fs.promises.statfs === "function" ? await fs.promises.statfs(to).catch(() => null) : null;
    if (disk && disk.bavail * disk.bsize < need + 500e6) throw new Error("space");
    const one = async (f) => {
      await fs.promises.mkdir(path.dirname(path.join(to, f.rel)), { recursive: true });
      await fs.promises.copyFile(path.join(from, f.rel), path.join(to, f.rel));
      run.done += f.size;
    };
    const queue = todo.filter((f) => !lib.isReady(f.rel));
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let f = queue.shift(); f && !run.stop; f = queue.shift()) await one(f);
    }));
    if (run.stop) throw new Error("stopped");
    for (const f of todo.filter((x) => lib.isReady(x.rel))) await one(f);
    await fs.promises.rm(note, { force: true });
    return total;
  }
  /** @param {string} [from] none: go on with what the note says */
  function start(from) {
    if (run && !run.over) return false;
    from = from || noted();
    if (!from || !fs.existsSync(from) || lib.samePath(from, to)) return false;
    fs.mkdirSync(to, { recursive: true });
    fs.writeFileSync(note, JSON.stringify({ from }));
    const me = (run = { done: 0, total: 0, over: false, stop: false, error: "" });
    copy(from).then(
      (total) => {
        me.over = true;
        log.info(`the bots were copied (${Math.round(total / 1e6)} MB)`);
        onDone({ ok: true, mb: Math.round(total / 1e6) });
      },
      (e) => {
        me.over = true;
        me.stop = true;
        me.error = String((e && e.message) || e);
        log.warn(`the bots were not copied: ${me.error}`);
        onDone({ ok: false, why: me.error, mb: 0 });
      }
    );
    return true;
  }
  return {
    start,
    pending: () => !!noted(),
    /** { working, part 0..1, mb, totalMb, error } */
    status: () => (run ? { working: !run.over, part: run.total ? run.done / run.total : 0, mb: Math.round(run.done / 1e6), totalMb: Math.round(run.total / 1e6), error: run.error } : null),
  };
}

module.exports = { create };
