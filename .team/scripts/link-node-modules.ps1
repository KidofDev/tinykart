# Shares the main checkout's node_modules with a worktree (disk is nearly full).
# Every top-level entry is a junction to MAIN\node_modules\<entry>, except @chrono/*
# which points at the worktree's own packages so each agent tests its own code.
param([Parameter(Mandatory)][string]$Main, [Parameter(Mandatory)][string]$Worktree)
$src = Join-Path $Main 'node_modules'
$dst = Join-Path $Worktree 'node_modules'
New-Item -ItemType Directory -Force $dst | Out-Null
Get-ChildItem -Force $src | Where-Object { $_.Name -ne '@chrono' } | ForEach-Object {
  $link = Join-Path $dst $_.Name
  if (-not (Test-Path $link)) {
    if ($_.PSIsContainer) { New-Item -ItemType Junction -Path $link -Target $_.FullName | Out-Null }
    else { Copy-Item $_.FullName $link }
  }
}
$chrono = Join-Path $dst '@chrono'
New-Item -ItemType Directory -Force $chrono | Out-Null
$map = @{ 'app' = 'app' }
Get-ChildItem -Directory (Join-Path $Worktree 'packages') | ForEach-Object { $map[$_.Name] = "packages\$($_.Name)" }
$map.GetEnumerator() | ForEach-Object {
  $link = Join-Path $chrono $_.Key
  if (-not (Test-Path $link)) { New-Item -ItemType Junction -Path $link -Target (Join-Path $Worktree $_.Value) | Out-Null }
}
Write-Output "linked $dst"
