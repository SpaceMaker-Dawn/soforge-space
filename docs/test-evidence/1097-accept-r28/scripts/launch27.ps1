$ErrorActionPreference = "Continue"
# launch27.ps1 - plain instance for the user's real login. NO host-resolver-rules, NO mock this round.
$exe = "D:/code/github/soforge-space/node_modules/electron/dist/electron.exe"
$ud = "C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27/userdata"
$main = "D:\code\github\soforge-space\apps\desktop\out\main"
$dir = "C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27"
if (Test-Path $ud) { Write-Output "ABORT=userdata already exists"; exit 3 }
New-Item -ItemType Directory -Force -Path $ud | Out-Null
$argList = @("--user-data-dir=$ud", "--remote-debugging-port=9333", "--remote-debugging-address=127.0.0.1", $main)
$p = Start-Process -FilePath $exe -ArgumentList $argList -PassThru -RedirectStandardOutput "$dir/out27.log" -RedirectStandardError "$dir/err27.log"
Write-Output ("PID=" + $p.Id)
Start-Sleep -Seconds 12
$p.Refresh()
Write-Output ("ALIVE12=" + (-not $p.HasExited))
Write-Output ("PORTS=" + ((Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in 9333 } | ForEach-Object { $_.LocalPort }) -join ","))
Write-Output ("UD_FILES=" + @(Get-ChildItem -Path $ud -Recurse -File -Force -ErrorAction SilentlyContinue).Count)
