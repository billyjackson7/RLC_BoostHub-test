# Listens to the microphone with Windows' own speech recognition, on this PC only: no internet, nothing is recorded or kept.
# Started by ear.js while the player streams in the career and has switched it on. One line of JSON for everything it has to say:
#   {"t":"ready","lang":"de-DE"} {"t":"none","have":"en-US"} {"t":"nomic"} {"t":"level","v":12}
#   {"t":"heard","text":"...","conf":0.7,"by":"key|one|free","level":64,"alt":["...","..."]}
param([string]$Lang = "en", [string]$Words, [string]$Names, [int]$Parent = 0, [string]$Wave = "")
# (Wave: a folder of files one by one, or one long file instead of the microphone: for our own tests)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
function Say($o) { [Console]::Out.WriteLine((ConvertTo-Json $o -Compress)); [Console]::Out.Flush() }
try { [Diagnostics.Process]::GetCurrentProcess().PriorityClass = "BelowNormal" } catch { }
try { Add-Type -AssemblyName System.Speech } catch { Say @{ t = "none"; have = "" }; exit 3 }
$SR = "System.Speech.Recognition"
$all = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers())
$own = (Get-Culture).Name
$info = $all | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq $Lang } | Sort-Object { if ($_.Culture.Name -eq $own) { 0 } else { 1 } } | Select-Object -First 1
if (-not $info) { Say @{ t = "none"; have = (($all | ForEach-Object { $_.Culture.Name }) -join ",") }; exit 3 }
$e = New-Object "$SR.SpeechRecognitionEngine" $info
$e.MaxAlternates = 4

function Build($list, $tag) {
  $c = New-Object "$SR.Choices"; $c.Add([string[]]$list)
  $b = New-Object "$SR.GrammarBuilder" $c; $b.Culture = $info.Culture
  $g = New-Object "$SR.Grammar" $b; $g.Name = "key$tag"; $g.Priority = 5
  # the same words in the middle of a sentence: anything before and after them
  $d = New-Object "$SR.GrammarBuilder"; $d.AppendDictation()
  $some = New-Object "$SR.GrammarBuilder" $d, 0, 1
  $o = New-Object "$SR.GrammarBuilder"; $o.Culture = $info.Culture
  $o.Append($some); $o.Append((New-Object "$SR.GrammarBuilder" $c)); $o.Append($some)
  $h = New-Object "$SR.Grammar" $o; $h.Name = "one$tag"; $h.Priority = 2
  return $g, $h
}
function Lines($file) { if ($file -and (Test-Path -LiteralPath $file)) { @(Get-Content -LiteralPath $file -Encoding UTF8 | Where-Object { $_.Trim() }) } else { @() } }

$free = New-Object "$SR.DictationGrammar"; $free.Name = "free"; $e.LoadGrammar($free)
$list = Lines $Words
if ($list.Count) { foreach ($g in (Build $list "")) { $e.LoadGrammar($g) } }
$script:named = @(); $script:stamp = ""
function Fresh {
  $now = if ($Names -and (Test-Path -LiteralPath $Names)) { (Get-Item -LiteralPath $Names).LastWriteTimeUtc.Ticks.ToString() } else { "" }
  if ($now -eq $script:stamp) { return }
  $script:stamp = $now
  foreach ($g in $script:named) { $e.UnloadGrammar($g) }
  $script:named = @()
  $n = Lines $Names
  if ($n.Count) { $script:named = @(Build $n "+"); foreach ($g in $script:named) { $e.LoadGrammar($g) } }
}
Fresh
function Tell($r, $level) {
  $alt = @($r.Alternates | Select-Object -Skip 1 | ForEach-Object { $_.Text } | Where-Object { $_ -ne $r.Text } | Select-Object -Unique)
  Say @{ t = "heard"; text = $r.Text; conf = [Math]::Round($r.Confidence, 3); by = $r.Grammar.Name.TrimEnd("+"); level = $level; alt = $alt }
}
if ($Wave -and (Test-Path -LiteralPath $Wave -PathType Container)) {
  Say @{ t = "ready"; lang = $info.Culture.Name }
  foreach ($f in (Get-ChildItem -LiteralPath $Wave -Filter *.wav | Sort-Object Name)) { $e.SetInputToWaveFile($f.FullName); $r = $e.Recognize(); if ($r) { Tell $r 50 } else { Say @{ t = "heard"; text = ""; conf = 0; by = "free"; level = 0; alt = @() } } }
  exit 0
}
try { if ($Wave) { $e.SetInputToWaveFile($Wave) } else { $e.SetInputToDefaultAudioDevice() } } catch { Say @{ t = "nomic" }; exit 4 }
Register-ObjectEvent $e SpeechRecognized -SourceIdentifier heard | Out-Null
Register-ObjectEvent $e RecognizeCompleted -SourceIdentifier over | Out-Null
$e.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
Say @{ t = "ready"; lang = $info.Culture.Name }
$peak = 0; $top = 0; $tick = 0; $shown = -1
while ($true) {
  Start-Sleep -Milliseconds 150
  $v = $e.AudioLevel; if ($v -gt $peak) { $peak = $v }; if ($v -gt $top) { $top = $v }
  foreach ($x in @(Get-Event)) {
    Remove-Event -EventIdentifier $x.EventIdentifier
    if ($x.SourceIdentifier -eq "heard") { Tell $x.SourceEventArgs.Result $peak; $peak = 0 }
    elseif ($x.SourceIdentifier -eq "over") { Say @{ t = "nomic" }; exit 4 }
  }
  $tick++
  if ($tick % 7 -eq 0) {
    if ([Math]::Abs($top - $shown) -ge 4) { Say @{ t = "level"; v = $top }; $shown = $top }
    $top = 0
    if ($Parent -and -not (Get-Process -Id $Parent -ErrorAction SilentlyContinue)) { exit 0 }
    Fresh
  }
  # (nobody spoke for a while: a door that slammed is not how loud the next sentence was)
  if ($tick % 40 -eq 0) { $peak = $v }
}
