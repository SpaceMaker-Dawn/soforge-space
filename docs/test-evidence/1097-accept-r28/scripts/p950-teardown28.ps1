$ErrorActionPreference = "Continue"
# p950-teardown28.ps1 - round 28 teardown (user authorised "tear it down now")
# Kills only electron.exe processes whose command line carries --user-data-dir pointing at sf-accept-1097-r27,
# verifies ports 9333 / 51554 are released, then deletes the r27 temp profile dir.
# Red lines: never touch sf-accept-1094* and never touch the real profile; auth.bin is only hashed, never read.
# ASCII-only: PowerShell 5.1 + BOM-less UTF-8 + a Chinese comment ending in a lead byte swallows the next statement line.
$EV = "D:/code/github/soforge-space/docs/test-evidence/1097-accept-r28"
$out = "$EV/p950-teardown28.out"
$lines = @()
function L($k, $v) { $script:lines += ($k + " " + $v) }
$needle = "sf-accept-1097-r27"
$udRoot = "C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27"
$ud = "$udRoot/userdata"

$procs = @(Get-CimInstance Win32_Process | Where-Object { (([string]::Copy($_.CommandLine)) -match [regex]::Escape($needle)) -and ($_.Name -eq "electron.exe") })
L "AT" (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
L "PRE_PROCS" $procs.Count
foreach ($p in $procs) {
  $cl = [string]::Copy($p.CommandLine)
  $hasFlag = $cl -match "--user-data-dir"
  $pointsR27 = $cl -match [regex]::Escape($needle)
  L "PRE_PID" ("pid={0} ppid={1} hasUserDataMember={2} cmdContainsR27Needle={3}" -f $p.ProcessId, $p.ParentProcessId, $hasFlag, $pointsR27)
}
foreach ($port in @(9333, 51554)) {
  $c = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq $port })
  L "PRE_PORT" ("port={0} owners={1}" -f $port, (($c | ForEach-Object { $_.OwningProcess }) -join ","))
}
foreach ($n in @("auth.bin", "harness.json", "harness-audit.jsonl")) {
  $f = Join-Path $ud $n
  if (Test-Path $f) {
    $i = Get-Item $f
    $h = (Get-FileHash -Path $f -Algorithm SHA256).Hash.ToLower()
    L "PRE_CREDS" ("{0} bytes={1} mtime={2} sha256={3}" -f $n, $i.Length, $i.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss"), $h)
  } else { L "PRE_CREDS" ("{0} absent" -f $n) }
}

foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction Continue }
Start-Sleep -Seconds 6
$alive = @(Get-CimInstance Win32_Process | Where-Object { (([string]::Copy($_.CommandLine)) -match [regex]::Escape($needle)) -and ($_.Name -eq "electron.exe") })
L "ALIVE_AFTER_KILL" $alive.Count
L "ELECTRON_TOTAL_AFTER" @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'").Count
foreach ($port in @(9333, 51554)) {
  $c = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq $port })
  L "POST_PORT" ("port={0} listening={1}" -f $port, $c.Count)
}

Remove-Item -LiteralPath $udRoot -Recurse -Force -ErrorAction Continue
Start-Sleep -Seconds 2
L "UDROOT_EXISTS" (Test-Path $udRoot)
L "UDROOT_GLOB" (@(Get-ChildItem "C:/Users/jsong/AppData/Local/Temp" -Directory -Filter "sf-accept-1097-r27*" -Force).Count)

$rp = Join-Path $env:APPDATA "SoForge Harness"
foreach ($n in @("auth.bin", "harness-audit.jsonl")) {
  $f = Join-Path $rp $n
  if (Test-Path $f) {
    $i = Get-Item $f
    $h = (Get-FileHash -Path $f -Algorithm SHA256).Hash.ToLower()
    L "REALPROFILE" ("{0} bytes={1} mtime={2} sha256={3}" -f $n, $i.Length, $i.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss"), $h)
  } else { L "REALPROFILE" ("{0} absent" -f $n) }
}
foreach ($d in @(Get-ChildItem "C:/Users/jsong/AppData/Local/Temp" -Directory -Filter "sf-accept-*" -Force)) {
  $ab = Join-Path $d.FullName "userdata/auth.bin"
  if (Test-Path $ab) { $ei = (Get-Item $ab).Length } else { $ei = "n/a" }
  L "TEMPDIR" ("{0} userdataAuthBin={1} bytes={2}" -f $d.Name, (Test-Path $ab), $ei)
}
L "DONE" "p950"
Set-Content -LiteralPath $out -Value $lines -Encoding ASCII
Write-Output ($lines -join "`n")
