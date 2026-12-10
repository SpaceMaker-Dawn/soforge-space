param([string]$Tag = "pre")
$ErrorActionPreference = "Continue"
# p952-residue-recheck.ps1 - round 28 independent credential-residue check (run once pre-teardown, once post-teardown)
# Records only: path existence, file names, byte sizes, mtimes, SHA-256 fingerprints. Never reads auth.bin / harness.json content.
# ASCII-only on purpose: PowerShell 5.1 decodes BOM-less UTF-8 as CP936, and a Chinese comment ending in a char whose last byte
# is a lead byte (e.g. U+3002 = E3 80 82) pairs with the following 0x0A and SILENTLY SWALLOWS THE NEXT LINE. Observed in r28 v1:
# the $names assignment and the $EV assignment disappeared, so credHits was a false 0 and the .out file was never written.
$EV = "D:/code/github/soforge-space/docs/test-evidence/1097-accept-r28"
$needle = "sf-accept-1097-r27"
$udRoot = "C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27"
$lines = @()
function L($k, $v) { $script:lines += ($k + " " + $v) }
L "TAG" $Tag
L "AT" (Get-Date -Format "yyyy-MM-dd HH:mm:ss")

$procs = @(Get-CimInstance Win32_Process | Where-Object { (([string]::Copy($_.CommandLine)) -match [regex]::Escape($needle)) })
L "PROCS_MATCHING_NEEDLE" $procs.Count
foreach ($p in $procs) { L "PROC" ("pid={0} name={1}" -f $p.ProcessId, $p.Name) }
foreach ($port in @(9333, 51554)) {
  $c = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq $port })
  L "PORT" ("port={0} listening={1} owners={2}" -f $port, $c.Count, (($c | ForEach-Object { $_.OwningProcess }) -join ","))
}
L "R27_UDROOT_EXISTS" (Test-Path $udRoot)

$names = @("auth.bin", "harness.json", "harness-audit.jsonl", "Cookies", "Login Data", "Web Data", "operational_log")
L "DIAG_NAMES" ("count={0} first={1}" -f $names.Count, $names[0])
$hits = 0
foreach ($d in @(Get-ChildItem "C:/Users/jsong/AppData/Local/Temp" -Directory -Filter "sf-accept-*" -Force)) {
  $all = @(Get-ChildItem -LiteralPath $d.FullName -Recurse -File -Force -ErrorAction SilentlyContinue)
  $found = @($all | Where-Object { $names -contains $_.Name })
  $authLike = (($all | Where-Object { $_.Name -like "*auth*" } | ForEach-Object { $_.Name }) -join "/")
  L "SCAN" ("{0} filesScanned={1} credHits={2} authLike={3}" -f $d.Name, $all.Count, $found.Count, $authLike)
  foreach ($i in $found) {
    $hits++
    $h = (Get-FileHash -Path $i.FullName -Algorithm SHA256 -ErrorAction SilentlyContinue).Hash
    $rel = $i.FullName.Substring($d.FullName.Length + 1)
    if ($h) { $hs = $h.ToLower() } else { $hs = "unreadable" }
    L "CREDS_HIT" ("{0}/{1} bytes={2} mtime={3} sha256={4}" -f $d.Name, $rel, $i.Length, $i.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss"), $hs)
  }
}
L "CREDS_HITS_TOTAL" $hits

$rp = Join-Path $env:APPDATA "SoForge Harness"
foreach ($n in @("auth.bin", "harness-audit.jsonl")) {
  $f = Join-Path $rp $n
  if (Test-Path $f) {
    $i = Get-Item $f
    $h = (Get-FileHash -Path $f -Algorithm SHA256).Hash.ToLower()
    L "REALPROFILE" ("{0} bytes={1} mtime={2} sha256prefix={3}" -f $n, $i.Length, $i.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss"), $h.Substring(0, 8))
  } else { L "REALPROFILE" ("{0} absent" -f $n) }
}
foreach ($n in @("1094", "1094-r3", "1094-r4")) {
  $d = "C:/Users/jsong/AppData/Local/Temp/sf-accept-$n"
  if (Test-Path $d) {
    $all = @(Get-ChildItem -LiteralPath $d -Recurse -File -Force -ErrorAction SilentlyContinue)
    $newest = @($all | Sort-Object LastWriteTime -Descending | Select-Object -First 1)
    if ($newest.Count) { $nm = $newest[0].LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss") } else { $nm = "n/a" }
    L "MUST_NOT_TOUCH" ("sf-accept-{0} exists=True files={1} newestMtime={2}" -f $n, $all.Count, $nm)
  } else { L "MUST_NOT_TOUCH" ("sf-accept-{0} exists=False" -f $n) }
}
L "DONE" ("p952-" + $Tag)
Set-Content -LiteralPath "$EV/p952-residue-recheck-${Tag}.out" -Value $lines -Encoding ASCII
Write-Output ($lines -join "`n")
