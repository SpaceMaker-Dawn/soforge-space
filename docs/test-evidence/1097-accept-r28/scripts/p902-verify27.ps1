$ErrorActionPreference = "Continue"
$needle = "sf-accept-1097-r27"
$ud = "C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27/userdata"
$alive = @()
foreach ($p in Get-CimInstance Win32_Process) {
  $cl = [string]$p.CommandLine
  if (($cl -match [regex]::Escape($needle)) -and ($p.Name -eq "electron.exe")) { $alive += ("{0}" -f $p.ProcessId) }
}
Write-Output ("R27_ELECTRON=" + $(if ($alive.Count) { $alive -join "," } else { "none" }))
Write-Output ("ELECTRON_TOTAL=" + @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'").Count)
$ports = @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in 9333 } | ForEach-Object { $_.LocalPort } | Sort-Object -Unique)
Write-Output ("PORTS_LISTENING=" + $(if ($ports.Count) { $ports -join "," } else { "none" }))
Write-Output ("UD_EXISTS=" + (Test-Path $ud))
$rp = "$env:APPDATA/SoForge Harness"
foreach ($n in @("auth.bin", "harness-audit.jsonl")) {
  $f = Join-Path $rp $n
  if (Test-Path $f) {
    $i = Get-Item $f
    $h = (Get-FileHash -Path $f -Algorithm SHA256).Hash.ToLower()
    Write-Output ("REALPROFILE=" + $n + " bytes=" + $i.Length + " mtime=" + $i.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss") + " sha256=" + $h)
  } else { Write-Output ("REALPROFILE=" + $n + " absent") }
}
$all = @(Get-ChildItem -Path "C:/Users/jsong/AppData/Local/Temp" -Directory -Filter "sf-accept-1097*" -Force)
foreach ($d in $all) { Write-Output ("TEMPDIR=" + $d.Name + " userdata=" + (Test-Path (Join-Path $d.FullName "userdata"))) }
