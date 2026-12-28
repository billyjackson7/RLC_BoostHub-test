"use strict";
// A well-rehearsed team as one mind (issue 131): the rule, the strength, the download. Nothing is fetched or started here.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { EventEmitter } = require("events");
const { Readable } = require("stream");
const HM = require("../core/plugins/bot-tuning/hivemind");
const T = require("../core/plugins/bot-tuning/tuning");
const { tempDir } = require("./fixtures/temp");

const lines = (ids) => ids.map((id) => ({ id, goals: 0 }));
const series = (eventId, home, away, more = {}) => ({ id: `${eventId}-${home}`, eventId, played: true, games: [{ homeLines: lines(home), awayLines: lines(away) }, { homeLines: lines(home), awayLines: lines(away) }], ...more });
const season = (n, events, fixtures) => ({ season: n, events, fixtures });
const major = (id) => ({ id, kind: "major" });

test("well-rehearsed: the same three in two Majors or World Championships, this season or an earlier one", () => {
  const past = season(1, [major(10), { id: 11, kind: "worlds" }, { id: 12, kind: "open" }], [series(10, [1, 2, 3], [4, 5, 6]), series(10, [1, 2, 3], [7, 8, 9]), series(11, [7, 8, 9], [3, 1, 2]), series(12, [4, 5, 6], [7, 8, 9])]);
  const state = { season: 2, seasonHistory: [past], events: [major(20)], fixtures: [series(20, [4, 5, 6], [1, 2, 30])] };
  assert.equal(HM.bigEvents(state, [2, 3, 1]), 2, "a Major and the Worlds, two series of one event count once, the order of names does not matter");
  assert.ok(HM.rehearsed(state, [1, 2, 3]));
  assert.equal(HM.bigEvents(state, [4, 5, 6]), 2, "one last season, one now; the Open is not one of the big ones");
  assert.equal(HM.bigEvents(state, [7, 8, 9]), 2);
  // a new player: a new trio, and it starts at nothing
  assert.equal(HM.bigEvents(state, [1, 2, 30]), 1);
  assert.ok(!HM.rehearsed(state, [1, 2, 30]));
  assert.equal(HM.bigEvents(state, [1, 2, 31]), 0);
});

test("well-rehearsed: only what was played counts, a substitution in the series does not, odd saves are no error", () => {
  const sub = { eventId: 10, played: true, games: [{ homeLines: lines([1, 2, 3]), awayLines: lines([4, 5, 6]) }, { homeLines: lines([1, 2, 9]), awayLines: lines([4, 5, 6]) }] };
  const state = { season: 1, events: [major(10), major(13), { id: 14, kind: "major", mode: 2 }], fixtures: [sub, series(13, [1, 2, 3], [4, 5, 6], { played: false }), series(14, [1, 2, 3], [4, 5, 6]), null, { eventId: 10, played: true }] };
  assert.equal(HM.bigEvents(state, [1, 2, 3]), 0);
  assert.equal(HM.bigEvents(state, [4, 5, 6]), 1);
  for (const s of [null, {}, { seasonHistory: [null, {}], fixtures: null }]) assert.equal(HM.bigEvents(s, [1, 2, 3]), 0);
  assert.equal(HM.bigEvents(state, [4, 5]), 0);
  assert.equal(HM.bigEvents(state, null), 0);
});

test("strength: a weaker team sees the play later, never earlier; too weak or too strong a team keeps the usual bots", () => {
  for (const ms of [5, 8, 12, 17, 20]) {
    const native = HM.nativeAt(ms);
    let before = -1;
    for (let t = native + HM.ABOVE - 0.001; t >= HM.FLOOR; t -= 0.02) {
      const s = HM.strengthFor(t, ms);
      assert.ok(s && s.delay >= before && s.delay <= 30, `${t} at ${ms} ms`);
      before = s.delay;
    }
    assert.equal(HM.strengthFor(native, ms).delay, 0);
    for (const t of [native + HM.ABOVE + 0.01, HM.FLOOR - 0.01, NaN, null, undefined]) assert.equal(HM.strengthFor(t, ms), null);
  }
  assert.equal(HM.strengthFor(HM.nativeAt(8) - 0.45, 8).delay, 10);
});

test("strength: before its first match a decision is expected to take longer than in its test", () => {
  for (const ms of [6, 9, 15]) assert.equal(HM.expected(ms), 15);
  assert.equal(HM.expected(17), 17);
  for (const ms of [20, 30, null, undefined, 0]) assert.equal(HM.expected(ms), HM.TOO_SLOW_MS);
});

test("strength: a slower PC makes it weaker, so it is delayed less there, and past a point it does not play", () => {
  for (let ms = 5; ms < 40; ms++) assert.ok(HM.nativeAt(ms + 1) <= HM.nativeAt(ms));
  assert.ok(HM.strengthFor(1.1, 8).delay > HM.strengthFor(1.1, 15).delay);
  assert.equal(HM.strengthFor(1.1, 25), null);
  assert.equal(HM.strengthFor(HM.FLOOR, 30), null);
  assert.deepEqual(HM.strengthFor(1, undefined), HM.strengthFor(1, HM.TOO_SLOW_MS), "not measured: as on the slowest PC it plays on");
});

test("a match's report: broken or too slow in its own right, not because the game was slow", () => {
  assert.equal(HM.judge(null), null);
  assert.equal(HM.judge({ failed: null, rates: [[120, 120, 118], [119, 120, 30]] }), null, "one bad minute");
  assert.equal(HM.judge({ failed: null, rates: [[120, 120, 30], [120, 120, 28]] }), "too slow on this PC");
  assert.equal(HM.judge({ failed: null, rates: [[60, 60, 30], [70, 66, 28]] }), null, "the game itself ran at half speed");
  assert.equal(HM.judge({ failed: null, rates: [[120, 120, 118]], ms: 34 }), "too slow on this PC", "it answers, but too late");
  assert.equal(HM.judge({ failed: null, rates: [[120, 120, 118]], ms: 17 }), null);
  assert.match(HM.judge({ failed: "did not load in time" }), /did not load/);
});

test("one agent and one command for the three cars, each with its own name and kit", () => {
  const car = (name) => HM.tomlFor({ name, loadout: "C:\\a\\kit.toml", root: "C:\\py", command: '.\\python.exe -c "x"', agentId: "boosthub/chadgpt/t1" });
  const [a, b] = [car('Zen "Z"'), car("Alpha")];
  assert.equal(T.tomlString(a, "name"), 'Zen "Z"');
  assert.equal(T.tomlString(a, "loadout_file"), "C:/a/kit.toml");
  assert.match(a, /^hivemind = true$/m);
  for (const k of ["agent_id", "run_command", "root_dir"]) assert.equal(T.tomlString(a, k), T.tomlString(b, k));
  assert.match(a, /AGPL-3\.0/);
  const spec = HM.relaySpec("C:\\bots\\chadgpt", 99, 0);
  assert.equal(spec.delay, 60);
  assert.match(spec.cmd, /ChadGPT\.exe --device cpu --threads 1$/);
});

// ------------------------------------------------------------------ the download, from a made-up server

function server(files) {
  const asked = [];
  const get = (url, _o, done) => {
    asked.push(url);
    const req = new EventEmitter();
    /** @type {any} */ (req).destroy = (e) => req.emit("error", e);
    setImmediate(() => {
      const hit = files[url];
      if (!hit) return req.emit("error", new Error("offline"));
      const res = Readable.from(hit.body ? [hit.body.subarray(0, 5), hit.body.subarray(5)] : []);
      Object.assign(res, { statusCode: hit.code || 200, headers: hit.to ? { location: hit.to } : {} });
      done(res);
    });
    return req;
  };
  return { get, asked };
}

test("the download: follows the way to the file, takes only the very file we know, over https", async () => {
  const dir = tempDir("hm-");
  const file = path.join(dir, "x.zip");
  const body = Buffer.from("the author's release");
  const want = { bytes: body.length, sha256: crypto.createHash("sha256").update(body).digest("hex") };
  const { get } = server({ "https://a/x": { code: 302, to: "https://b/x" }, "https://b/x": { body }, "https://a/plain": { code: 302, to: "http://b/x" }, "https://a/none": { code: 404 } });
  try {
    let seen = 0;
    assert.equal(await HM.download("https://a/x", file, { ...want, get, onProgress: (n) => (seen = n) }), body.length);
    assert.equal(seen, body.length);
    assert.deepEqual(fs.readFileSync(file), body);
    await assert.rejects(HM.download("https://a/x", file, { ...want, sha256: "0".repeat(64), get }), /checksum/);
    await assert.rejects(HM.download("https://a/x", file, { ...want, bytes: want.bytes + 1, get }), /not the one we know/);
    await assert.rejects(HM.download("https://a/x", file, { ...want, bytes: 3, get }), /too large/);
    await assert.rejects(HM.download("https://a/plain", file, { ...want, get }), /only https/);
    await assert.rejects(HM.download("https://a/none", file, { ...want, get }), /HTTP 404/);
    await assert.rejects(HM.download("https://a/gone", file, { ...want, get }), /no connection/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** a stand-in for child_process.spawn: `play(exe, args)` gives [exit code, output] */
const spawner = (play) => (exe, args) => {
  const c = new EventEmitter();
  Object.assign(c, { stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
  setImmediate(() => {
    const [code, out] = play(exe, args);
    /** @type {any} */ (c).stdout.emit("data", out);
    c.emit("exit", code);
  });
  return c;
};
const answer = (ms) => `ChadGPT check: bundled checkpoint 1, 6 files match SHA256SUMS; cpu bf16 (fp32 weights, timed {'bf16': ${ms + 5}, 'fp32': ${ms}}), 1 thread(s); one team decision 38.5 ms, actions [1, 2, 3]; ready in 3.1 s. OK`;

test("installing: all or nothing, tried once, one thread or two, whichever is faster; removing leaves nothing", async () => {
  const root = tempDir("hm-");
  const dir = path.join(root, "bots", "chadgpt");
  const real = { bytes: HM.BOT.bytes, sha256: HM.BOT.sha256 };
  const body = Buffer.from("zip");
  Object.assign(HM.BOT, { bytes: 3, sha256: crypto.createHash("sha256").update(body).digest("hex") });
  const { get } = server({ [HM.BOT.url]: { body } });
  const play = (one, two) => (exe, args) => {
    if (exe === "python") {
      assert.equal(args[0], "-I");
      const exeFile = HM.exeOf(args[4]);
      fs.mkdirSync(path.dirname(exeFile), { recursive: true });
      fs.writeFileSync(exeFile, "MZ");
      return [0, ""];
    }
    const n = Number(args[args.indexOf("--threads") + 1]);
    const ms = n === 1 ? one : two;
    return ms == null ? [1, "Traceback"] : [0, answer(ms)];
  };
  try {
    const stages = [];
    assert.ok(!HM.ready(dir));
    assert.deepEqual(await HM.install({ dir, python: "python", get, spawn: spawner(play(14, 9)), stage: (s) => stages.push(s) }), { ms: 9, threads: 2 });
    assert.deepEqual([...new Set(stages)], ["files", "unpack", "test"]);
    assert.ok(HM.ready(dir));
    assert.equal(HM.noted(dir).license, "AGPL-3.0");
    assert.deepEqual(fs.readdirSync(path.dirname(dir)), ["chadgpt"], "no archive, no half folder left");
    // a PC on which two threads do not help
    assert.deepEqual(await HM.recheck(dir, { spawn: spawner(play(31, 17)) }), { ms: 17, threads: 2 });
    assert.deepEqual(await HM.recheck(dir, { spawn: spawner(play(40, 44)) }), { ms: 40, threads: 1 });
    assert.ok(HM.noted(dir).ms > HM.TOO_SLOW_MS);
    // its test fails, or the file is another one: the one that is here stays
    await assert.rejects(HM.install({ dir, python: "python", get, spawn: spawner(play(null, null)) }), /ended with 1/);
    HM.BOT.sha256 = "0".repeat(64);
    await assert.rejects(HM.install({ dir, python: "python", get, spawn: spawner(play(14, 9)) }), /checksum/);
    assert.ok(HM.ready(dir));
    assert.deepEqual(fs.readdirSync(path.dirname(dir)), ["chadgpt"]);
    HM.remove(dir);
    assert.deepEqual(fs.readdirSync(path.dirname(dir)), []);
  } finally {
    Object.assign(HM.BOT, real);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
