# Start the Second Look bridge in the background (Windows).
#   .\start-bridge.ps1            start (does nothing if it already runs)
#   .\start-bridge.ps1 -Restart   stop it and start again (after an update)
#   .\start-bridge.ps1 -Stop      stop it
# Logs: bridge.out.log and bridge.err.log next to this file.
# Keep this file ASCII only: Windows PowerShell 5.1 reads it in the ANSI code page.
param([int]$Port = 8791, [switch]$Restart, [switch]$Stop)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Get-BridgePid {
  $c = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c) { return $c.OwningProcess } else { return $null }
}
function Stop-Bridge {
  $p = Get-BridgePid
  if ($p) { Stop-Process -Id $p -Force; Start-Sleep -Milliseconds 500; Write-Host "stopped (pid $p)" } else { Write-Host "not running" }
}

if ($Stop -or $Restart) { Stop-Bridge }
if ($Stop) { return }
if (Get-BridgePid) { Write-Host "Second Look bridge already runs on port $Port (use -Restart)"; return }

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Error "Node.js not found. Install it from nodejs.org, then run this again." }
if (-not (Test-Path (Join-Path $root "node_modules\ws"))) {
  Write-Host "installing dependencies..."
  Push-Location $root; npm install --no-audit --no-fund | Out-Null; Pop-Location
}
$env:SECOND_LOOK_PORT = "$Port"
Start-Process -FilePath $node -ArgumentList "`"$(Join-Path $root 'bridge\server.js')`"" -WorkingDirectory $root `
  -RedirectStandardOutput (Join-Path $root "bridge.out.log") -RedirectStandardError (Join-Path $root "bridge.err.log") -WindowStyle Hidden | Out-Null
Start-Sleep -Seconds 1
if (Get-BridgePid) {
  Write-Host "Second Look bridge runs on http://localhost:$Port"
  Write-Host "In Figma Desktop: Plugins > Development > Second Look"
} else {
  Write-Host "the bridge did not start, see bridge.err.log"
  Get-Content (Join-Path $root "bridge.err.log") -Tail 20
}
