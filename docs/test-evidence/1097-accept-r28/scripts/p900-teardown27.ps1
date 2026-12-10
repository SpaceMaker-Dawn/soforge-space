$ErrorActionPreference = "Continue"
$needle = "sf-accept-1097-r27"
$targets = @()
foreach ($p in Get-CimInstance Win32_Process) {
  $cl = [string]$p.CommandLine
  if ($cl -match [regex]::Escape($needle) -and $p.Name -eq "electron.exe") {
    $targets += [pscustomobject]@{ Pid = $p.ProcessId; Head = $cl.Substring(0, [Math]::Min(120, $cl.Length)) }
  }
}
Write-Output ("MATCHED=" + $targets.Count)
foreach ($t in $targets) { Write-Output ("KILL=" + $t.Pid + " " + $t.Head) }
foreach ($t in $targets) { Stop-Process -Id $t.Pid -Force -ErrorAction Continue }
Start-Sleep -Seconds 4
Write-Output "SLEEP_DONE"
