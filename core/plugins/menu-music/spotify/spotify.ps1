# Controls the Spotify app on this PC through Windows' own media controls, the ones behind the media keys. No sign-in, no
# account, no internet: it sees what Windows shows about the song and presses its buttons. Started by remote.js while the
# player has chosen Spotify; it ends with BoostHub (its input closes) and then gives Spotify back its volume.
# In:  one line of JSON each: {"c":"toggle|play|pause|next|prev|shuffle|open"} {"c":"volume","v":0-100} {"c":"duck","v":0.05-1}
#      {"c":"pace","v":ms}
# Out: {"t":"state",...} whenever something changed, {"t":"art","song":"...","url":"data:..."}, {"t":"none"} (this Windows has none)
$ErrorActionPreference = "Stop"
$utf8 = New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
function Say($o) { [Console]::Out.WriteLine((ConvertTo-Json $o -Compress)); [Console]::Out.Flush() }
try { [Diagnostics.Process]::GetCurrentProcess().PriorityClass = "BelowNormal" } catch { }

# Windows' mixer: the volume of one app (the slider "Spotify" in the volume mixer)
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
namespace BoostHub {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevices { [PreserveSig] int All(int flow, int mask, out IDeviceList list); }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceList { [PreserveSig] int Count(out int n); [PreserveSig] int Item(int i, out IDevice d); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevice { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISessions { int A(); int B(); [PreserveSig] int List(out ISessionList l); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISessionList { [PreserveSig] int Count(out int n); [PreserveSig] int Item(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISession2 { int A(); int B(); int C(); int D(); int E(); int F(); int G(); int H(); int I(); int J(); int K(); [PreserveSig] int Pid(out uint pid); }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IVolume { [PreserveSig] int Set(float v, ref Guid ctx); [PreserveSig] int Get(out float v); [PreserveSig] int SetMute(bool m, ref Guid ctx); [PreserveSig] int GetMute(out bool m); }
  public static class Mixer {
    static List<IVolume> Of(int[] pids) {
      var found = new List<IVolume>();
      IDeviceList list; int n; Guid id = typeof(ISessions).GUID;
      if (((IDevices)new Devices()).All(0, 1, out list) != 0 || list.Count(out n) != 0) return found;
      for (int i = 0; i < n; i++) {
        IDevice d; object o; ISessionList l; int m;
        if (list.Item(i, out d) != 0 || d.Activate(ref id, 23, IntPtr.Zero, out o) != 0) continue;
        if (((ISessions)o).List(out l) != 0 || l.Count(out m) != 0) continue;
        for (int k = 0; k < m; k++) {
          object s; uint pid;
          if (l.Item(k, out s) != 0) continue;
          var two = s as ISession2; var vol = s as IVolume;
          // (a session of several processes answers with a code above 0 and still says the first one)
          if (two == null || vol == null || two.Pid(out pid) < 0) continue;
          if (Array.IndexOf(pids, (int)pid) >= 0) found.Add(vol);
        }
      }
      return found;
    }
    /** 0 to 1, or -1: the app has no sound open */
    public static float Get(int[] pids) {
      float v = -1;
      foreach (var x in Of(pids)) { float y; if (x.Get(out y) == 0 && y > v) v = y; }
      return v;
    }
    public static void Set(int[] pids, float v) {
      Guid none = Guid.Empty;
      foreach (var x in Of(pids)) { x.Set(Math.Max(0, Math.Min(1, v)), ref none); if (v > 0) x.SetMute(false, ref none); }
    }
  }
  public static class Keys {
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    /** play/pause for this one window, as from a media key: for a Spotify that has not played anything yet */
    public static void Play(IntPtr h) { PostMessage(h, 0x319, h, (IntPtr)(14 << 16)); }
  }
}
'@

$manager = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  [void][Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $ext = [System.WindowsRuntimeSystemExtensions].GetMethods()
  $asTask = $ext | Where-Object { $_.Name -eq "AsTask" -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
  function Await($op, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    if (-not $task.Wait(3000)) { throw "Windows did not answer" }
    $task.Result
  }
  $manager = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { [Console]::Error.WriteLine($_.Exception.Message); Say @{ t = "none" }; exit 3 }

$MEDIA = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$there = (Test-Path "Registry::HKEY_CLASSES_ROOT\spotify")
$pace = 1000; $duck = 1.0; $base = -1.0; $set = -1.0
$lastSaid = ""; $artOf = ""; $artTries = 0; $clock = [Diagnostics.Stopwatch]::StartNew()

function Apps { @(Get-Process -Name "Spotify" -ErrorAction SilentlyContinue) }
function Session { foreach ($s in $manager.GetSessions()) { if ($s.SourceAppUserModelId -match "spotify") { return $s } }; return $null }
# $base is the player's own volume, $set what we last put into the mixer for it; while quieter that is a part of $base
function Put($ids) { $script:set = [Math]::Round($script:base * $script:duck, 3); [BoostHub.Mixer]::Set($ids, $script:set) }
function Level($ids) {
  if (-not $ids.Count) { return }
  $now = [BoostHub.Mixer]::Get($ids)
  if ($now -lt 0) { return }
  if ($script:set -ge 0 -and [Math]::Abs($now - $script:set) -lt 0.015) { return }
  # moved in Windows' mixer: that is the player's wish, as loud as it is now
  $script:base = [Math]::Min(1.0, $now / $script:duck); $script:set = $now
}
function Art($s, $song) {
  $m = Await ($s.TryGetMediaPropertiesAsync()) $MEDIA
  if (-not $m.Thumbnail) { return "" }
  $st = Await ($m.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
  # (Windows PowerShell sees only a bare object here, without its size: read it as a stream of .NET)
  $in = [System.IO.WindowsRuntimeStreamExtensions].GetMethod("AsStreamForRead", [Type[]]@([Windows.Storage.Streams.IInputStream])).Invoke($null, @($st))
  $mem = New-Object IO.MemoryStream
  try { $in.CopyTo($mem) } finally { $in.Dispose() }
  $b = $mem.ToArray()
  if ($b.Length -lt 100 -or $b.Length -gt 1500000) { return "" }
  $kind = if ($b[0] -eq 0x89) { "image/png" } else { "image/jpeg" }
  return "data:$kind;base64," + [Convert]::ToBase64String($b)
}
function Look {
  $apps = Apps; $ids = [int[]]@($apps | ForEach-Object { $_.Id }); $s = Session
  try { Level $ids } catch { }
  $o = [ordered]@{ t = "state"; there = [bool]($there -or $apps.Count); open = [bool]($apps.Count); ready = [bool]$s; playing = $false; title = ""; artist = ""; shuffle = $null; volume = $(if ($ids.Count -and $script:base -ge 0) { [int][Math]::Round($script:base * 100) } else { $null }) }
  $song = ""
  if ($s) {
    $i = $s.GetPlaybackInfo()
    $o.playing = "$($i.PlaybackStatus)" -eq "Playing"
    if ($i.Controls.IsShuffleEnabled) { $o.shuffle = [bool]$i.IsShuffleActive }
    $m = Await ($s.TryGetMediaPropertiesAsync()) $MEDIA
    $o.title = "$($m.Title)"; $o.artist = "$($m.Artist)"
    $song = "$($m.Title)|$($m.Artist)"
  }
  $line = ConvertTo-Json $o -Compress
  if ($line -ne $script:lastSaid) { $script:lastSaid = $line; [Console]::Out.WriteLine($line); [Console]::Out.Flush() }
  # the cover comes a moment after the title: a few looks for it, once per song
  if ($song -ne $script:artOf) { $script:artOf = $song; $script:artTries = 5 }
  elseif ($script:artTries -gt 0 -and $song.Length -gt 1) {
    $script:artTries--
    $url = Art $s $song
    if ($url) { $script:artTries = 0; Say @{ t = "art"; song = $song; url = $url } }
  }
}
function Do-It($x) {
  $s = Session; $b = [bool]
  switch ($x.c) {
    "pace" { $script:pace = [Math]::Max(300, [int]$x.v); return }
    "open" { Start-Process "spotify:" -WindowStyle Minimized; return }
    # (1.0, not 1: with a whole number Min and Max round to 0 or 1)
    "volume" { $script:base = [Math]::Max(0.0, [Math]::Min(1.0, [double]$x.v / 100)); Put ([int[]]@(Apps | ForEach-Object { $_.Id })); return }
    "duck" {
      $ids = [int[]]@(Apps | ForEach-Object { $_.Id }); try { Level $ids } catch { }
      $script:duck = [Math]::Max(0.05, [Math]::Min(1.0, [double]$x.v)); if ($script:base -ge 0) { Put $ids }; return
    }
  }
  if (-not $s) {
    if ($x.c -eq "toggle" -or $x.c -eq "play") { $w = Apps | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if ($w) { [BoostHub.Keys]::Play($w.MainWindowHandle) } }
    return
  }
  switch ($x.c) {
    "toggle" { [void](Await ($s.TryTogglePlayPauseAsync()) $b) }
    "play" { [void](Await ($s.TryPlayAsync()) $b) }
    "pause" { [void](Await ($s.TryPauseAsync()) $b) }
    "next" { [void](Await ($s.TrySkipNextAsync()) $b) }
    "prev" { [void](Await ($s.TrySkipPreviousAsync()) $b) }
    "shuffle" { [void](Await ($s.TryChangeShuffleActiveAsync(-not [bool]$s.GetPlaybackInfo().IsShuffleActive)) $b) }
  }
}

# (not [Console]::In: its ReadLineAsync waits for the line and nothing else would run)
$in = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$next = $in.ReadLineAsync()
$soon = 0
try {
  while ($true) {
    try { Look } catch { [Console]::Error.WriteLine($_.Exception.Message) }
    $wait = if ($soon -gt 0) { $soon--; 250 } else { $pace }
    if ($next.Wait($wait)) {
      $text = $next.Result
      if ($null -eq $text) { break }
      $next = $in.ReadLineAsync()
      try { Do-It (ConvertFrom-Json $text) } catch { [Console]::Error.WriteLine($_.Exception.Message) }
      $soon = 5 # what a button does shows at once
    }
  }
} finally {
  if ($duck -lt 1 -and $base -ge 0) { $duck = 1.0; try { Put ([int[]]@(Apps | ForEach-Object { $_.Id })) } catch { } }
}
