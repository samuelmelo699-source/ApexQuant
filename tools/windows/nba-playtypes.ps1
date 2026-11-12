# ModelCitizenApp: daily NBA play-type pull (runs on the owner's Windows PC).
# NBA.com blocks cloud servers, so this runs on a home connection, then sends the data to the site.
# Uses only what ships with Windows 10/11 (PowerShell + curl.exe). No Odds API, no betting data.
# Set up once with install-nba-playtypes.ps1 (it saves the upload password and schedules this script daily).
$ErrorActionPreference = 'Stop'
$Dir = Join-Path $env:USERPROFILE 'ModelCitizen'
$Log = Join-Path $Dir 'nba-playtypes.log'
$Site = 'https://modelcitizenapp.netlify.app'
function Log($m) { $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m"; Write-Host $line; Add-Content -Path $Log -Value $line -Encoding UTF8 }
New-Item -ItemType Directory -Force -Path $Dir | Out-Null

# the upload password, saved encrypted for this Windows user by the installer
$TokenFile = Join-Path $Dir 'upload-token.dat'
if (-not (Test-Path $TokenFile)) { Log 'No upload password saved. Run install-nba-playtypes.ps1 first.'; exit 1 }
$sec = Get-Content $TokenFile | ConvertTo-SecureString
$Token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))

# NBA season, e.g. 2026-27 (a new season starts in October)
$now = Get-Date; $y = if ($now.Month -ge 9) { $now.Year } else { $now.Year - 1 }
$Season = "$y-$((($y + 1) % 100).ToString('00'))"
$Types = 'Isolation','Transition','PRBallHandler','PRRollman','Postup','Spotup','Handoff','Cut','OffScreen','OffRebound'
$Tmp = Join-Path $Dir 'tmp'; New-Item -ItemType Directory -Force -Path $Tmp | Out-Null
$UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
$Utf8 = New-Object System.Text.UTF8Encoding $false

function Get-NBA($type, $who, $group, $file) {
  $url = "https://stats.nba.com/stats/synergyplaytypes?LeagueID=00&PerMode=Totals&PlayType=$type&PlayerOrTeam=$who&SeasonType=Regular%20Season&SeasonYear=$Season&TypeGrouping=$group"
  for ($try = 1; $try -le 3; $try++) {
    # NBA.com hangs on command-line requests that send the old x-nba-stats-* headers; these browser-like headers work
    & curl.exe -s --compressed --max-time 40 -o $file -A $UA -H 'Accept: application/json, text/plain, */*' -H 'Accept-Language: en-US,en;q=0.9' -H 'Origin: https://www.nba.com' -H 'Referer: https://www.nba.com/' -H 'Connection: keep-alive' -H 'Sec-Fetch-Site: same-site' -H 'Sec-Fetch-Mode: cors' -H 'Sec-Fetch-Dest: empty' $url
    if ($LASTEXITCODE -eq 0 -and (Test-Path $file) -and ((Get-Item $file).Length -gt 200)) {
      $txt = [IO.File]::ReadAllText($file, [Text.Encoding]::UTF8)
      if ($txt.TrimStart().StartsWith('{')) { return $txt }
    }
    Log "  $type $who $group try $try failed (curl $LASTEXITCODE), waiting before retry"
    Start-Sleep -Seconds (30 * $try)
  }
  throw "NBA.com did not answer for $type $who"
}

try {
  Log "Pulling NBA play types for $Season"
  $team = @(); $player = @()
  foreach ($t in $Types) {
    $a = Get-NBA $t 'T' 'defensive' (Join-Path $Tmp "T_$t.json"); Start-Sleep -Seconds 4
    $b = Get-NBA $t 'P' 'offensive' (Join-Path $Tmp "P_$t.json"); Start-Sleep -Seconds 4
    # sent exactly as NBA.com returned them (the site unpacks them)
    $team += ('"' + $t + '":' + $a.Trim())
    $player += ('"' + $t + '":' + $b.Trim())
    Log "  $t ok"
  }
  $body = '{"season":"' + $Season + '","team":{' + ($team -join ',') + '},"player":{' + ($player -join ',') + '}}'
  $BodyFile = Join-Path $Tmp 'upload.json'; [IO.File]::WriteAllText($BodyFile, $body, $Utf8)
  $resp = & curl.exe -s --max-time 60 -X POST -H 'content-type: application/json' -H "x-upload-token: $Token" --data-binary "@$BodyFile" "$Site/api/scheme-upload"
  Log "Upload: $resp"
  if ($resp -notmatch '"ok":true') { exit 2 }
} catch {
  Log "FAILED: $($_.Exception.Message)"; exit 3
} finally {
  Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
}
