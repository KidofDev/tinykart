# Arrête l'équipe : tue les agents wmux, ferme leurs panes, supprime les worktrees déjà mergés
# dans la branche d'intégration (jamais un worktree avec des modifications non commitées).
# Usage : powershell -File scripts/team-down.ps1 [-Roles dev] [-Base redesign] [-DryRun]
param([string[]]$Roles = @(), [string]$Base = 'redesign', [switch]$DryRun)
$ErrorActionPreference = 'Stop'
$Main = (git rev-parse --show-toplevel).Trim() -replace '/', '\'
$Parent = Split-Path $Main -Parent
$Repo = Split-Path $Main -Leaf
$wmux = 'wmux'
if (-not (Get-Command wmux -ErrorAction SilentlyContinue)) { $wmux = Join-Path $env:LOCALAPPDATA 'Programs\wmux\resources\cli-bin\wmux' }
if ($Roles.Count -eq 0) { $Roles = @('research', 'system', 'screens', 'dev') }
$Roles = $Roles | ForEach-Object { $_ -split ',' } | Where-Object { $_ }
$agents = (& $wmux agent list | ConvertFrom-Json).agents
foreach ($role in $Roles) {
  foreach ($a in ($agents | Where-Object { $_.label -eq "team-$role" })) {
    if ($DryRun) { Write-Output "[dry] kill $($a.agentId) / close $($a.surfaceId)"; continue }
    & $wmux agent kill $a.agentId | Out-Null
    & $wmux close-surface $a.surfaceId | Out-Null
    Write-Output "$role : agent arrêté"
  }
  $wt = Join-Path $Parent "$Repo-$role"
  if (Test-Path $wt) {
    $dirty = git -C $wt status --porcelain --untracked-files=no
    $merged = git branch --merged $Base --list "team/$role"
    if ($dirty) { Write-Warning "$role : modifications non commitées, worktree conservé"; continue }
    if (-not $merged) { Write-Warning "$role : team/$role pas encore mergée dans $Base, worktree conservé"; continue }
    if ($DryRun) { Write-Output "[dry] remove $wt"; continue }
    # les jonctions node_modules sont retirées avant, pour ne jamais toucher au node_modules principal
    $nm = Join-Path $wt 'node_modules'
    if (Test-Path $nm) { cmd /c rmdir /s /q "$nm" | Out-Null }
    git worktree remove $wt
    git branch -d "team/$role" | Out-Null
    Write-Output "$role : worktree supprimé"
  }
}
