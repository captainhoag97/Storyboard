# Install the storyboard skill into ~/.claude/skills/storyboard (overwrites our own skill there).
# Usage: powershell -ExecutionPolicy Bypass -File scripts/install-skill.ps1
# ASCII only on purpose: Windows PowerShell 5.1 reads BOM-less scripts as ANSI.
$ErrorActionPreference = 'Stop'
$app = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$src = Join-Path $app 'skill\storyboard'
$dst = Join-Path $HOME '.claude\skills\storyboard'

if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
New-Item -ItemType Directory -Force $dst | Out-Null
Copy-Item -Path (Join-Path $src '*') -Destination $dst -Recurse -Force

$skill = Join-Path $dst 'SKILL.md'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$text = [IO.File]::ReadAllText($skill, $utf8).Replace('{{APP_DIR}}', ($app -replace '\\', '/'))
[IO.File]::WriteAllText($skill, $text, $utf8)

Write-Output "Installed storyboard skill -> $dst"
Write-Output "APP_DIR = $($app -replace '\\', '/')"
