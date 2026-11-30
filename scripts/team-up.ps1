# Lance l'équipe d'agents dans wmux (idempotent).
# Usage : powershell -File scripts/team-up.ps1 [-Roles research,system] [-DryRun]
# Pour chaque rôle : worktree ../tinykart-<role> sur team/<role> (depuis la branche d'intégration),
# node_modules relié par jonctions, nouveau pane wmux, Claude Code avec son modèle et son effort,
# brief envoyé comme premier message. Un rôle dont l'agent tourne déjà n'est pas relancé.
param(
  [string[]]$Roles = @(),
  [string]$Base = 'redesign',
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$Main = (git rev-parse --show-toplevel).Trim() -replace '/', '\'
$Parent = Split-Path $Main -Parent
$Repo = Split-Path $Main -Leaf
$wmux = 'wmux'
if (-not (Get-Command wmux -ErrorAction SilentlyContinue)) {
  $wmux = Join-Path $env:LOCALAPPDATA 'Programs\wmux\resources\cli-bin\wmux.cmd'
  if (-not (Test-Path $wmux)) { $wmux = Join-Path $env:LOCALAPPDATA 'Programs\wmux\resources\cli-bin\wmux' }
}

# rôle -> modèle, effort (table de .team/PANES.md / docs/TEAM.md)
$Team = [ordered]@{
  research = @{ model = 'sonnet'; effort = 'medium' }
  system   = @{ model = 'sonnet'; effort = 'medium' }
  screens  = @{ model = 'sonnet'; effort = 'medium' }
  dev      = @{ model = 'sonnet'; effort = 'high' }
}
if ($Roles.Count -eq 0) { $Roles = @($Team.Keys) }
$Roles = $Roles | ForEach-Object { $_ -split ',' } | Where-Object { $_ }

$panesFile = Join-Path $Main '.team\PANES.md'
$agents = (& $wmux agent list | ConvertFrom-Json).agents

foreach ($role in $Roles) {
  if (-not $Team.Contains($role)) { Write-Warning "rôle inconnu : $role"; continue }
  $cfg = $Team[$role]
  $wt = Join-Path $Parent "$Repo-$role"
  $branch = "team/$role"

  # 1. worktree
  if (-not (Test-Path $wt)) {
    $exists = git branch --list $branch
    if ($DryRun) { Write-Output "[dry] git worktree add $wt $branch" }
    elseif ($exists) { git worktree add $wt $branch | Out-Null }
    else { git worktree add -b $branch $wt $Base | Out-Null }
  }
  if (-not $DryRun -and -not (Test-Path (Join-Path $wt 'node_modules'))) {
    & (Join-Path $Main '.team\scripts\link-node-modules.ps1') -Main $Main -Worktree $wt | Out-Null
  }

  # 2. agent déjà vivant ?
  $alive = $agents | Where-Object { $_.label -eq "team-$role" -and $_.status -eq 'running' }
  if ($alive) { Write-Output "$role : déjà actif ($($alive.surfaceId))"; continue }

  # 3. pane (réutilise celui de PANES.md s'il existe encore) + Claude Code
  # PowerShell 5.1 casse les guillemets imbriqués vers un exe natif : la commande n'a pas d'espace
  # entre guillemets, et le brief est envoyé ensuite avec wmux send.
  $prompt = "Tu es l'agent $role. Lis .team/briefs/$role.md et .team/PROTOCOL.md puis commence .team/tasks/$role.md."
  $cmd = "claude --model $($cfg.model) --effort $($cfg.effort) --permission-mode bypassPermissions -n $role"
  if ($DryRun) { Write-Output "[dry] pane $role : $cmd (cwd $wt) puis : $prompt"; continue }
  $known = (Get-Content $panesFile -Encoding utf8 | Where-Object { $_ -match "^| $role |" }) -split '|' | ForEach-Object { $_.Trim() }
  $livePanes = (& $wmux list-panes | ConvertFrom-Json).panes.paneId
  if ($known.Count -gt 4 -and $known[4] -and ($livePanes -contains $known[4])) { $pane = $known[4] }
  else { $pane = (& $wmux split --down | ConvertFrom-Json).paneId }
  $spawn = & $wmux agent spawn --cmd $cmd --label "team-$role" --cwd $wt --pane $pane --replace-tab | ConvertFrom-Json
  if (-not $spawn.surfaceId) { Write-Warning "$role : échec du lancement"; continue }
  & $wmux rename-surface $spawn.surfaceId $role | Out-Null
  Start-Sleep -Seconds 12
  & $wmux send --surface $spawn.surfaceId $prompt | Out-Null
  Start-Sleep -Milliseconds 500
  & $wmux send-key --surface $spawn.surfaceId enter | Out-Null

  # 4. PANES.md
  $line = "| $role | $($cfg.model) | $($cfg.effort) | $pane | $($spawn.surfaceId) | $($spawn.agentId) | $wt | $branch |"
  $content = Get-Content $panesFile -Encoding utf8 | Where-Object { $_ -notmatch "^\| $role \|" }
  ($content + $line) | Set-Content $panesFile -Encoding utf8
  Write-Output "$role : lancé ($($spawn.surfaceId))"
}
