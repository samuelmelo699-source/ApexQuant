# ModelCitizenApp: one-time setup of the daily NBA play-type pull on this Windows PC.
# 1) copies nba-playtypes.ps1 to %USERPROFILE%\ModelCitizen
# 2) asks for the upload password (the same value as SCHEME_UPLOAD_TOKEN in Netlify) and saves it encrypted for this Windows user
# 3) schedules the pull every day at 10:07 AM and when you sign in (if the PC was off at 10:07, it runs as soon as it can)
# 4) runs it once now
# Run:  powershell -ExecutionPolicy Bypass -File install-nba-playtypes.ps1
# Remove later:  Unregister-ScheduledTask -TaskName 'ModelCitizen NBA play types' -Confirm:$false
$ErrorActionPreference = 'Stop'
$Dir = Join-Path $env:USERPROFILE 'ModelCitizen'
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$Src = Join-Path $PSScriptRoot 'nba-playtypes.ps1'
$Dst = Join-Path $Dir 'nba-playtypes.ps1'
Copy-Item $Src $Dst -Force

$TokenFile = Join-Path $Dir 'upload-token.dat'
if (-not (Test-Path $TokenFile) -or $args -contains '-NewPassword') {
  $sec = Read-Host 'Paste the upload password (the same one you put in Netlify as SCHEME_UPLOAD_TOKEN)' -AsSecureString
  $sec | ConvertFrom-SecureString | Set-Content -Path $TokenFile
  Write-Host 'Password saved (encrypted, only this Windows user can read it).'
}

$Name = 'ModelCitizen NBA play types'
$Action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Dst`""
$Daily = New-ScheduledTaskTrigger -Daily -At '10:07 AM'
$Logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"; $Logon.Delay = 'PT10M'
$Set = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
Register-ScheduledTask -TaskName $Name -Action $Action -Trigger @($Daily, $Logon) -Settings $Set -Description 'Pulls NBA.com play-type stats and sends them to modelcitizenapp.netlify.app (free, no betting data).' -Force | Out-Null
Write-Host "Scheduled '$Name' (daily 10:07 AM + 10 min after sign-in)."

Write-Host 'Running it once now (takes about 2 minutes)...'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Dst
Write-Host "Done. Log: $(Join-Path $Dir 'nba-playtypes.log')"
