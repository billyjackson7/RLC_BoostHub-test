"use strict";
// Tests leave nothing on the disk: test/fixtures/temp.js, and every test uses it.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { tempDir, removeTree, sweep, ROOT } = require("./fixtures/temp");

const HELPER = path.join(__dirname, "fixtures", "temp.js");
/** a process of its own that makes a folder with a file in it, says where, and then does `then` */
const code = (then) => `
  const { tempDir } = require(${JSON.stringify(HELPER)});
  const fs = require("fs"), path = require("path");
  const dir = tempDir("rlc-temptest-");
  fs.mkdirSync(path.join(dir, "a", "b"), { recursive: true });
  fs.writeFileSync(path.join(dir, "a", "b", "c.txt"), "x");
  process.stdout.write(dir + "\\n");
  ${then}`;
const run = (then) => {
  const r = spawnSync(process.execPath, ["-e", code(then)], { encoding: "utf8" });
  return { dir: r.stdout.split("\n")[0], status: r.status };
};

test("a test's folder is there while it runs and gone afterwards, also after a failure", () => {
  const a = tempDir("rlc-temptest-");
  const b = tempDir("rlc-temptest-");
  assert.notEqual(a, b);
  assert.deepEqual(fs.readdirSync(a), [], "empty");
  assert.equal(path.dirname(path.dirname(a)), ROOT);
  for (const [then, status] of [["", 0], ["process.exit(3)", 3], ["throw new Error('no')", 1]]) {
    const r = run(then);
    assert.equal(r.status, status);
    assert.ok(r.dir.startsWith(ROOT), r.dir);
    assert.equal(fs.existsSync(path.dirname(r.dir)), false, then || "the end");
  }
});

test("what is written while the process ends goes as well", () => {
  const r = run(`process.on("exit", () => { fs.mkdirSync(path.join(dir, "late"), { recursive: true }); fs.writeFileSync(path.join(dir, "late", "x"), "x"); }); tempDir("rlc-temptest-");`);
  assert.equal(fs.existsSync(path.dirname(r.dir)), false);
});

test("a link is taken out, never followed", () => {
  const dir = tempDir("rlc-temptest-");
  const outside = path.join(dir, "outside"), tree = path.join(dir, "tree");
  fs.mkdirSync(path.join(outside, "deep"), { recursive: true });
  fs.writeFileSync(path.join(outside, "deep", "keep.txt"), "keep me");
  fs.mkdirSync(path.join(tree, "sub"), { recursive: true });
  fs.symlinkSync(outside, path.join(tree, "sub", "link"), "junction");
  fs.writeFileSync(path.join(tree, "readonly.txt"), "x");
  fs.chmodSync(path.join(tree, "readonly.txt"), 0o444);
  removeTree(tree);
  assert.equal(fs.existsSync(tree), false);
  assert.equal(fs.readFileSync(path.join(outside, "deep", "keep.txt"), "utf8"), "keep me");
  // the folder itself may be a link too
  fs.symlinkSync(outside, tree, "junction");
  removeTree(tree);
  assert.equal(fs.existsSync(tree), false);
  assert.ok(fs.existsSync(path.join(outside, "deep", "keep.txt")));
  removeTree(path.join(dir, "never there"));
});

test("a killed test cannot tidy up: the next one does it, and leaves everybody who still runs alone", async () => {
  const child = spawn(process.execPath, ["-e", code("setInterval(() => {}, 1000);")], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const dir = await new Promise((resolve) => child.stdout.once("data", (d) => resolve(String(d).trim())));
    const theirs = path.dirname(dir);
    sweep(ROOT, 1000);
    assert.ok(fs.existsSync(path.join(dir, "a", "b", "c.txt")), "it still runs");
    const gone = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGKILL"); // our own child, started above
    await gone;
    assert.ok(fs.existsSync(theirs), "nobody tidied up");
    sweep(ROOT, 1000);
    assert.equal(fs.existsSync(theirs), false);
  } finally {
    child.kill("SIGKILL");
  }
  // only folders named after a process are ours to remove
  const other = tempDir("rlc-temptest-");
  fs.mkdirSync(path.join(other, "notes"));
  fs.mkdirSync(path.join(other, "0"));
  assert.equal(sweep(other, 1000), 0);
  assert.deepEqual(fs.readdirSync(other).sort(), ["0", "notes"]);
});

test("no test makes temporary folders by itself", () => {
  const found = [];
  const look = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) look(p);
      else if (/\.[cm]?js$/.test(e.name) && p !== HELPER && p !== __filename && /\bmkdtemp/.test(fs.readFileSync(p, "utf8"))) found.push(path.relative(__dirname, p));
    }
  };
  look(__dirname);
  assert.deepEqual(found, [], 'use tempDir("rlc-something-") of test/fixtures/temp.js: it removes the folder when the test is over');
});
