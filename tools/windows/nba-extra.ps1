# ModelCitizenApp: daily NBA.com extra stats pull (owner, Dec 17 2026: the nba_api endpoints), runs on the owner's Windows PC.
# NBA.com blocks cloud servers, so this runs on a home connection and sends the data to the site (/api/nba-extra-upload).
# Pulls: advanced box (season + last 10), player tracking (drives, passing, touches, rebounding, catch & shoot, pull-ups),
# hustle stats, shot zones (players + what each defense allows), and season defensive matchups (who guarded whom, per team).
# Uses only PowerShell + curl.exe. No Odds API, no betting data. Set up with install-nba-playtypes.ps1 (same upload password).
$ErrorActionPreference = 'Stop'
$Dir = Join-Path $env:USERPROFILE 'ModelCitizen'
$Log = Join-Path $Dir 'nba-extra.log'
$Site = 'https://modelcitizensapp.com'
function Log($m) { $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m"; Write-Host $line; Add-Content -Path $Log -Value $line -Encoding UTF8 }
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
$TokenFile = Join-Path $Dir 'upload-token.dat'
if (-not (Test-Path $TokenFile)) { Log 'No upload password saved. Run install-nba-playtypes.ps1 first.'; exit 1 }
$sec = Get-Content $TokenFile | ConvertTo-SecureString
$Token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
$now = Get-Date; $y = if ($now.Month -ge 9) { $now.Year } else { $now.Year - 1 }
$Season = "$y-$((($y + 1) % 100).ToString('00'))"
$Tmp = Join-Path $Dir 'tmpx'; New-Item -ItemType Directory -Force -Path $Tmp | Out-Null
$UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
$Utf8 = New-Object System.Text.UTF8Encoding $false
# every filter NBA.com's league endpoints may ask for, empty unless set (it ignores the ones an endpoint doesn't use)
$Base = "LeagueID=00&Season=$Season&SeasonType=Regular%20Season&PerMode=PerGame&College=&Conference=&Country=&DateFrom=&DateTo=&Division=&DraftPick=&DraftYear=&GameScope=&GameSegment=&Height=&LastNGames=0&Location=&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&Period=0&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&SeasonSegment=&ShotClockRange=&StarterBench=&TeamID=0&TwoWay=0&VsConference=&VsDivision=&Weight="
function Get-NBA($path, $query, $file) {
  $url = "https://stats.nba.com/stats/${path}?$query"   # braces: PowerShell would read "$path?" as one variable name
  for ($try = 1; $try -le 3; $try++) {
    & curl.exe -s --compressed --max-time 60 -o $file -A $UA -H 'Accept: application/json, text/plain, */*' -H 'Accept-Language: en-US,en;q=0.9' -H 'Origin: https://www.nba.com' -H 'Referer: https://www.nba.com/' -H 'Connection: keep-alive' -H 'Sec-Fetch-Site: same-site' -H 'Sec-Fetch-Mode: cors' -H 'Sec-Fetch-Dest: empty' $url
    if ($LASTEXITCODE -eq 0 -and (Test-Path $file) -and ((Get-Item $file).Length -gt 200)) {
      $txt = [IO.File]::ReadAllText($file, [Text.Encoding]::UTF8)
      if ($txt.TrimStart().StartsWith('{')) { return $txt.Trim() }
    }
    Log "  $path try $try failed (curl $LASTEXITCODE), waiting before retry"
    Start-Sleep -Seconds (30 * $try)
  }
  return $null
}
$parts = @(); $ok = 0; $bad = 0
function Add-Part($name, $path, $query) {
  $t = Get-NBA $path $query (Join-Path $Tmp "$name.json"); Start-Sleep -Seconds 4
  if ($t) { $script:parts += ('"' + $name + '":' + $t); $script:ok++; Log "  $name ok" } else { $script:bad++; Log "  $name skipped" }
}
try {
  Log "Pulling NBA.com extra stats for $Season"
  Add-Part 'adv' 'leaguedashplayerstats' "$Base&MeasureType=Advanced"
  Add-Part 'adv10' 'leaguedashplayerstats' ($Base.Replace('LastNGames=0', 'LastNGames=10') + '&MeasureType=Advanced')
  foreach ($m in 'Drives', 'Passing', 'Possessions', 'Rebounding', 'CatchShoot', 'PullUpShot') { Add-Part "trk_$m" 'leaguedashptstats' "$Base&PlayerOrTeam=Player&PtMeasureType=$m" }
  Add-Part 'hustle' 'leaguehustlestatsplayer' $Base
  Add-Part 'zones' 'leaguedashplayershotlocations' "$Base&DistanceRange=By%20Zone&MeasureType=Base"
  Add-Part 'zonesOpp' 'leaguedashteamshotlocations' "$Base&DistanceRange=By%20Zone&MeasureType=Opponent"
  # season matchups, one defensive team at a time (the whole league in one answer is too big), trimmed here to the main columns
  $mu = @()
  foreach ($tid in 1610612737..1610612766) {
    $t = Get-NBA 'leagueseasonmatchups' "LeagueID=00&Season=$Season&SeasonType=Regular%20Season&PerMode=Totals&DefTeamID=$tid&OffTeamID=&DefPlayerID=&OffPlayerID=" (Join-Path $Tmp "mu_$tid.json"); Start-Sleep -Seconds 4
    if (-not $t) { continue }
    try {
      $j = $t | ConvertFrom-Json; $rs = @($j.resultSets)[0]; $h = @($rs.headers)
      $ix = @{}; for ($i = 0; $i -lt $h.Count; $i++) { $ix[$h[$i]] = $i }
      $keep = 'OFF_PLAYER_ID','OFF_PLAYER_NAME','DEF_PLAYER_ID','DEF_PLAYER_NAME','GP','MATCHUP_MIN','PARTIAL_POSS','PLAYER_PTS','MATCHUP_FGM','MATCHUP_FGA','MATCHUP_FG3M','MATCHUP_FG3A','MATCHUP_AST','MATCHUP_TOV'
      foreach ($r in @($rs.rowSet)) {
        if ($ix.ContainsKey('PARTIAL_POSS') -and [double]$r[$ix['PARTIAL_POSS']] -lt 15) { continue }
        $vals = foreach ($k in $keep) { if ($ix.ContainsKey($k)) { $v = $r[$ix[$k]]; if ($v -is [string]) { '"' + ($v -replace '\\', '\\' -replace '"', '\"') + '"' } elseif ($null -eq $v) { 'null' } else { [string]$v } } else { 'null' } }
        $mu += ('[' + ($vals -join ',') + ']')
      }
    } catch { Log "  matchups $tid unreadable: $($_.Exception.Message)" }
  }
  if ($mu.Count) { $parts += ('"matchups":{"cols":["OFF_PLAYER_ID","OFF_PLAYER_NAME","DEF_PLAYER_ID","DEF_PLAYER_NAME","GP","MATCHUP_MIN","PARTIAL_POSS","PLAYER_PTS","MATCHUP_FGM","MATCHUP_FGA","MATCHUP_FG3M","MATCHUP_FG3A","MATCHUP_AST","MATCHUP_TOV"],"rows":[' + ($mu -join ',') + ']}'); $ok++; Log "  matchups ok ($($mu.Count) pairs)" } else { $bad++ }
  if (-not $ok) { Log 'Nothing came back from NBA.com.'; exit 2 }
  $body = '{"season":"' + $Season + '",' + ($parts -join ',') + '}'
  $BodyFile = Join-Path $Tmp 'upload.json'; [IO.File]::WriteAllText($BodyFile, $body, $Utf8)
  Log "Uploading $([math]::Round((Get-Item $BodyFile).Length / 1MB, 2)) MB ($ok parts, $bad skipped)"
  $resp = & curl.exe -s --max-time 120 -X POST -H 'content-type: application/json' -H "x-upload-token: $Token" --data-binary "@$BodyFile" "$Site/api/nba-extra-upload"
  Log "Upload: $resp"
  if ($resp -notmatch '"ok":true') { exit 3 }
} catch {
  Log "FAILED: $($_.Exception.Message)"; exit 4
} finally {
  Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
}
