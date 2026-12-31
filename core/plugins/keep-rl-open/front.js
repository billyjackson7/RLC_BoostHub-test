// @ts-check
"use strict";

/**
 * Keep Rocket League open: which window is in front. Every switch of ours goes through here, one way for all of them.
 *
 * A Rocket League in full screen minimises as soon as another window comes to the front: the player is thrown out of the
 * game. So one switch is exactly one switch, and there are moments in which there is none:
 *
 *  - it worked once: done. A second one only when Rocket League took the front back by itself, without a key or the mouse
 *  - Tab, Alt or the Windows key is held: the scoreboard, or the player is switching windows right now. Later, or not
 *  - the hub never covers a third program (a browser, Discord): the player went there on purpose
 *  - what is in front already stays as it is, nothing is pressed
 *
 * The script answers in one line: what happened | which program was in front | did anything move | the last key or mouse
 * move (Windows' own counter). Program names only, never a window's title.
 */

/** where the hub may take the front from: Rocket League, the desktop and the taskbar, nothing at all */
const FROM = ["RocketLeague", "explorer", "Idle", ""];
/** after a switch that worked: is it still there? */
const AGAIN_MS = 1500;
/** the player types or moves the mouse in Rocket League: within this time they are busy there */
const BUSY_MS = 3000;

const GAME = [
  "$p = Get-Process RocketLeague -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1",
  "if (-not $p) { \"none|||\"; exit }",
  "$h = $p.MainWindowHandle",
];

/** @typedef {{ from?: string, moved?: boolean, input?: number }} Info */
/** @typedef {{ polite?: boolean, quiet?: boolean, input?: number }} How */

/**
 * The script. polite: only from FROM; quiet: not while the player is busy in Rocket League; input: only when nobody
 * touched a key or the mouse since then.
 * @param {string[]} find sets $h (or answers "none") @param {How & { shown?: boolean }} [o]
 */
function script(find, o = {}) {
  return [
    "Add-Type -Namespace RlcCore -Name Win -MemberDefinition @\"",
    "[DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(System.IntPtr h);",
    "[DllImport(\"user32.dll\")] public static extern bool ShowWindowAsync(System.IntPtr h, int n);",
    "[DllImport(\"user32.dll\")] public static extern bool IsIconic(System.IntPtr h);",
    "[DllImport(\"user32.dll\")] public static extern System.IntPtr GetForegroundWindow();",
    "[DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);",
    "[DllImport(\"user32.dll\")] public static extern void keybd_event(byte k, byte s, uint f, System.UIntPtr e);",
    "[DllImport(\"user32.dll\")] public static extern bool IsWindow(System.IntPtr h);",
    "[DllImport(\"user32.dll\")] public static extern short GetAsyncKeyState(int k);",
    "[StructLayout(LayoutKind.Sequential)] public struct LAST { public uint size; public uint time; }",
    "[DllImport(\"user32.dll\")] static extern bool GetLastInputInfo(ref LAST l);",
    "public static uint Last() { LAST l = new LAST(); l.size = 8; GetLastInputInfo(ref l); return l.time; }",
    "public static uint Now() { return unchecked((uint)System.Environment.TickCount); }",
    "\"@",
    "function Owner($w) { $n = [uint32]0; [void][RlcCore.Win]::GetWindowThreadProcessId($w, [ref]$n); $n }",
    "function Held($keys) { foreach ($k in $keys) { if ([RlcCore.Win]::GetAsyncKeyState($k) -lt 0) { return $true } }; return $false }",
    "$from = ''",
    "function Say($what, $moved) { \"$what|$from|$moved|$([RlcCore.Win]::Last())\" }",
    ...find,
    ...(o.shown ? ["if (-not [RlcCore.Win]::IsIconic($h)) { \"shown|||\"; exit }"] : []),
    // any window of the program counts: MainWindowHandle is only one of them, and with another one in front the switch
    // would take the focus out of the game (jalon: tabbed out at every countdown)
    "$mine = Owner $h",
    "$front = Owner ([RlcCore.Win]::GetForegroundWindow())",
    "if ($front -ne 0) { $q = Get-Process -Id $front -ErrorAction SilentlyContinue; if ($q) { $from = $q.ProcessName } }",
    "if ($front -eq $mine) { Say 'ok' 0; exit }",
    ...(o.input != null ? [`if ([RlcCore.Win]::Last() -ne ${Math.max(0, Math.floor(Number(o.input) || 0))}) { Say 'left' 0; exit }`] : []),
    ...(o.polite ? [`if (@(${FROM.map((x) => `'${x}'`).join(", ")}) -notcontains $from) { Say 'other' 0; exit }`] : []),
    ...(o.quiet ? [`if ($from -eq 'RocketLeague' -and ([int64][RlcCore.Win]::Now() - [int64][RlcCore.Win]::Last()) -lt ${BUSY_MS}) { Say 'busy' 0; exit }`] : []),
    // Tab, Alt, the Windows keys: the scoreboard is open, or the player is switching windows
    "if (Held @(0x09, 0x12, 0x5B, 0x5C)) { Say 'held' 0; exit }",
    "if ([RlcCore.Win]::IsIconic($h)) { [void][RlcCore.Win]::ShowWindowAsync($h, 9) }",
    "[void][RlcCore.Win]::SetForegroundWindow($h)",
    "Start-Sleep -Milliseconds 60",
    "if ((Owner ([RlcCore.Win]::GetForegroundWindow())) -eq $mine) { Say 'ok' 1; exit }",
    // Windows said no. A tap of Alt makes it say yes, but with another key held it would be Alt+Tab, Alt+Enter (window or
    // full screen), Alt+Esc, Alt+Space or Alt+F4
    "if (Held @(0x09, 0x12, 0x0D, 0x1B, 0x20, 0x73, 0x5B, 0x5C)) { Say 'held' 0; exit }",
    "[RlcCore.Win]::keybd_event(0x12, 0, 0, [System.UIntPtr]::Zero); [RlcCore.Win]::keybd_event(0x12, 0, 2, [System.UIntPtr]::Zero)",
    "[void][RlcCore.Win]::SetForegroundWindow($h)",
    "Start-Sleep -Milliseconds 60",
    "if ((Owner ([RlcCore.Win]::GetForegroundWindow())) -eq $mine) { Say 'ok' 1 } else { Say 'fail' 0 }",
  ].join("\n");
}

/** the script's answer. @param {string} out @returns {[string, Info]} */
function read(out) {
  const line = String(out || "").trim().split(/\r?\n/).pop() || "";
  const [what, from = "", moved = "", input = ""] = line.split("|");
  return [what.trim() || "fail", { from: from.trim(), moved: moved.trim() === "1", input: Number(input) || 0 }];
}

/** @param {string} code @param {(res: string, info: Info) => void} done */
function run(code, done) {
  if (process.platform !== "win32") return void done("none", {});
  try {
    const { execFile } = require("child_process");
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", code], { windowsHide: true, timeout: 8000 }, (err, out) => (err ? done("fail", {}) : done(...read(String(out)))));
  } catch (e) {
    done("fail", {});
  }
}

/** Rocket League to the front: "ok", "none" (no window), "held", "left" or "fail" @param {(res: string, info: Info) => void} [done] @param {How} [how] */
const game = (done, how) => run(script(GAME, how), done || (() => {}));
/** the same, but only when it is minimised: "shown" when there is nothing to do @param {(res: string, info: Info) => void} [done] */
const shown = (done) => run(script(GAME, { shown: true }), done || (() => {}));
/** a window of this app (its handle as a number string) @param {string} handle @param {(res: string, info: Info) => void} [done] @param {How} [how] */
function window(handle, done = () => {}, how) {
  if (!/^[1-9][0-9]{0,19}$/.test(String(handle))) return void done("none", {});
  run(script([`$h = [System.IntPtr]::new([Int64]${handle})`, "if (-not [RlcCore.Win]::IsWindow($h)) { \"none|||\"; exit }"], how), done);
}

/**
 * One wish to have a window in front: asked at some moments until it is there, or until it is not wanted any more.
 * @param {{ name: string, why: string, delays: number[], how?: How, may: () => boolean, ask: (done: (res: string, info?: Info) => void, how: How) => void,
 *   got?: () => void, failed?: () => void, log: any, timers: any[] }} o
 */
function wish(o) {
  let over = false;
  let missed = false;
  const later = (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
    if (ms <= 0) return fn();
    const t = setTimeout(fn, ms);
    if (t && typeof t.unref === "function") t.unref();
    o.timers.push(t);
  };
  const again = (/** @type {Info} */ was) => {
    // Rocket League takes the front back by itself while it loads or shows its podium. A player who goes there presses a
    // key or clicks: then it is theirs, and nobody asks a second time
    o.may() &&
      o.ask(
        (res, info = {}) => {
          if (res === "ok" && info.moved && o.may()) (o.log.info(`${o.why}: ${o.name} was covered again (${info.from || "?"}), once more`), o.got && o.got());
          else if (res !== "ok") o.log.info(`${o.why}: left as it is (${res}, ${info.from || "?"} is in front)`);
        },
        { input: was.input }
      );
  };
  const once = () => {
    if (over || !o.may()) return;
    o.ask((res, info = {}) => {
      if (over || !o.may()) return;
      if (res === "ok") {
        over = true;
        o.log.info(info.moved === false ? `${o.why}: ${o.name} is in front already, nothing moved` : `${o.why}: ${o.name} comes to the front${info.from ? ` (${info.from} was)` : ""}`);
        if (o.got) o.got();
        if (info.moved && info.input) later(() => again(info), AGAIN_MS);
      } else if (res === "other" || res === "busy") {
        over = true;
        o.log.info(`${o.why}: ${o.name} stays behind, the player is ${res === "busy" ? "busy in Rocket League" : `in another program (${info.from || "?"})`}`);
      } else {
        if (!missed) o.log.info(`${o.why}: ${o.name} not in front yet (${res}${info.from ? `, ${info.from} is` : ""})`);
        missed = true;
        if (res === "fail" && o.failed) o.failed();
      }
    }, o.how || {});
  };
  for (const ms of o.delays) later(once, ms);
  return () => void (over = true);
}

module.exports = { FROM, script, read, game, shown, window, wish };
