"use strict";

/**
 * A developer build to hand on, as one ZIP:
 *
 *   node scripts/dev-build.js [out.zip]     (default: RLC-BoostHub-DevBuild.zip next to the main checkout)
 *
 *   RLC-BoostHub-Repo\   the source tree as git sees it: tracked files and new ones that are not ignored
 *   RLC-BoostHub-Play\   an install to start with "Start RLC BoostHub.bat"; its first start makes game\ from the
 *                        RL Career Hub on that PC
 *
 * Never in it: RL Career Hub itself, saves, settings, logs, anybody's music.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const lib = require("../installer/lib");

const REPO = path.resolve(__dirname, "..");
const git = (...a) => cp.execFileSync("git", a, { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] });
const main = path.dirname(path.resolve(REPO, git("rev-parse", "--git-common-dir").trim()));
const out = path.resolve(process.argv[2] || path.join(path.dirname(main), "RLC-BoostHub-DevBuild.zip"));
const version = require("../core/package.json").version;

const files = git("ls-files", "-co", "--exclude-standard", "-z").split("\0").filter((f) => f && fs.existsSync(path.join(REPO, f)));
const bad = files.filter((f) => /(^|\/)(node_modules|saves|\.claude)\/|\.log$|(^|\/)(coop\.json|access.*\.key)$/i.test(f));
if (bad.length) throw new Error("not for a build: " + bad.slice(0, 5).join(", "));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "boosthub-dev-"));
try {
  const put = (from, to) => (fs.mkdirSync(path.dirname(to), { recursive: true }), fs.copyFileSync(from, to));
  const repo = path.join(tmp, "RLC-BoostHub-Repo");
  const play = path.join(tmp, "RLC-BoostHub-Play");
  for (const f of files) {
    put(path.join(REPO, f), path.join(repo, f));
    if (/^(core|installer)\//.test(f)) put(path.join(REPO, f), path.join(play, f));
  }
  for (const doc of ["CHANGELOG.md", "FEATURES.md"]) put(path.join(REPO, doc), path.join(play, "core", doc));
  for (const f of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) if (fs.existsSync(path.join(REPO, f))) put(path.join(REPO, f), path.join(play, f));
  for (const d of ["plugins", "music", "backups", "logs"]) fs.mkdirSync(path.join(play, d));
  fs.writeFileSync(path.join(play, "install.json"), JSON.stringify({ app: "RLC BoostHub", coreVersion: version, gameVersion: null, hubDir: null, mode: "dev", repo: null, installedAt: new Date().toISOString() }, null, 2));
  fs.writeFileSync(path.join(play, "Start RLC BoostHub.bat"), lib.devLauncher("RLC BoostHub"));
  fs.writeFileSync(
    path.join(play, "READ ME FIRST.txt"),
    [
      `RLC BoostHub ${version}, developer build`,
      "",
      'Double-click "Start RLC BoostHub.bat".',
      "",
      "- An RL Career Hub that is still open is closed first.",
      "- The first start makes the folder game\\ from the RL Career Hub installed on this PC (it is not part of this build)",
      "  and copies your saves into data\\. The originals stay as they are. Later starts open the hub at once.",
      "- The BakkesMod plugin of this build takes the place of the one that is installed, while Rocket League is closed.",
      "  Starting your normal BoostHub puts its own back.",
      "- Music: put your own songs into music\\.",
      "- This build does not update itself.",
      "",
    ].join("\r\n")
  );
  fs.rmSync(out, { force: true });
  const ps = (s) => "'" + s.replace(/'/g, "''") + "'";
  cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory(${ps(tmp)}, ${ps(out)}, 'Optimal', $false)`], { stdio: "inherit" });
  console.log(`${out}: ${files.length} files of the repository, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
