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
Register-ScheduledTask -TaskName $Name -Action $Action -Trigger @($Daily, $Logon) -Settings $Set -Description 'Pulls NBA.com play-type stats and sends them to modelcitizensapp.com (free, no betting data).' -Force | Out-Null
Write-Host "Scheduled '$Name' (daily 10:07 AM + 10 min after sign-in)."

# second job (owner, Dec 17 2026): NBA.com extra stats (advanced box, tracking, hustle, shot zones, matchups), daily 10:27 AM
$Src2 = Join-Path $PSScriptRoot 'nba-extra.ps1'; $Dst2 = Join-Path $Dir 'nba-extra.ps1'
if (Test-Path $Src2) {
  Copy-Item $Src2 $Dst2 -Force
  $Action2 = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Dst2`""
  $Daily2 = New-ScheduledTaskTrigger -Daily -At '10:27 AM'; $Logon2 = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"; $Logon2.Delay = 'PT25M'
  $Set2 = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
  Register-ScheduledTask -TaskName 'ModelCitizen NBA extra stats' -Action $Action2 -Trigger @($Daily2, $Logon2) -Settings $Set2 -Description 'Pulls NBA.com advanced, tracking, hustle, shot-zone and matchup stats and sends them to modelcitizensapp.com (free).' -Force | Out-Null
  Write-Host "Scheduled 'ModelCitizen NBA extra stats' (daily 10:27 AM + 25 min after sign-in)."
}
Write-Host 'Running it once now (takes about 2 minutes)...'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Dst
if (Test-Path $Dst2) { Write-Host 'Running the extra stats pull once now (about 4 minutes)...'; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Dst2 }
Write-Host "Done. Logs: $(Join-Path $Dir 'nba-playtypes.log') and nba-extra.log"
