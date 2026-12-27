"use strict";

/**
 * Folders for tests, gone when the test is: tempDir("rlc-ranked-") makes one like fs.mkdtempSync did, and it is removed
 * as the process ends, whether the test passed or not. (Until December 2026 most tests left theirs behind: 228,000
 * folders, 58 GB of somebody's disk.) A test may remove its folder earlier; that is fine.
 *
 *   <temp>/rlc-tests/<pid>/rlc-ranked-Ab12Cd
 *
 * A process that is killed cannot tidy up. So everything of ours lies in one place, by the process that made it, and the
 * next test process removes what belongs to one that is no longer there. Nothing outside rlc-tests is ever touched.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(os.tmpdir(), "rlc-tests");
/** folders of dead processes one start removes at most: many test files start at once, and none should wait for it */
const SWEEP_MAX = 4;

/**
 * Removes a folder with everything in it. A link (a junction, too) is taken out as a link: what it points to stays.
 * What cannot be removed now (a file somebody still has open) stays for the next sweep; never an error for the test.
 */
function removeTree(dir) {
  let entries;
  try {
    if (fs.lstatSync(dir).isSymbolicLink()) return void unlink(dir);
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return; // not there (any more)
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && !e.isSymbolicLink()) removeTree(p);
    else unlink(p);
  }
  try {
    fs.rmdirSync(dir);
  } catch {
    // something in it is still open
  }
}
function unlink(p) {
  try {
    fs.unlinkSync(p);
  } catch {
    try {
      fs.chmodSync(p, 0o666); // read-only
      fs.unlinkSync(p);
    } catch {
      // open somewhere, or gone
    }
  }
}

/** is this process still there? (EPERM: it is, and somebody else's) */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/** the folders of processes that were killed before they could tidy up */
function sweep(root = ROOT, max = SWEEP_MAX) {
  let names = [];
  try {
    names = fs.readdirSync(root);
  } catch {
    return 0;
  }
  let n = 0;
  for (const name of names) {
    if (n >= max) break;
    if (!/^[1-9]\d*$/.test(name) || Number(name) === process.pid || alive(Number(name))) continue;
    removeTree(path.join(root, name));
    n++;
  }
  return n;
}

const mine = path.join(ROOT, String(process.pid));
let used = false;
const clear = () => removeTree(mine);

/** a new, empty folder for this test process: its path */
function tempDir(prefix = "rlc-test-") {
  if (!used) {
    used = true;
    sweep();
    removeTree(mine); // a dead process had our number
  }
  fs.mkdirSync(mine, { recursive: true });
  // last of all: a plugin or a kernel may write once more as the process ends
  process.removeListener("exit", clear);
  process.on("exit", clear);
  return fs.mkdtempSync(path.join(mine, prefix));
}

module.exports = { tempDir, removeTree, sweep, ROOT };
