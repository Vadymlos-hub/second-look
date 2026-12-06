# Second Look: one-time setup on Windows, for the current user only (no administrator rights).
# Easiest: double-click "Install Second Look.cmd" next to this file. Or:
#   powershell -ExecutionPolicy Bypass -File .\install.ps1                      set up and start the bridge
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -ProjectsDir <path>  the same, without the folder question
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -CheckOnly           only check what is installed, change nothing
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall           remove the autostart and the link, stop the bridge
# What it sets up:
#   0. Node.js if it is missing (winget, built into Windows); checks that Claude Code is installed.
#   1. Where your projects are kept (you choose; Documents\Second Look by default) -> second-look.json.
#   2. Autostart: a shortcut in the Startup folder starts the bridge (no window) when you sign in to Windows.
#   3. The secondlook://start link: the plugin's "Start the bridge" button opens it and Windows starts the bridge.
#   4. The bridge itself, now; then it copies the plugin's manifest path for Figma.
# Keep this file ASCII only: Windows PowerShell 5.1 reads it in the ANSI code page.
param([switch]$Uninstall, [switch]$CheckOnly, [string]$ProjectsDir = "")
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$vbs = Join-Path $root "bridge\start-hidden.vbs"
$wscript = Join-Path $env:WINDIR "System32\wscript.exe"
$lnk = Join-Path ([Environment]::GetFolderPath("Startup")) "Second Look bridge.lnk"
$key = "HKCU:\Software\Classes\secondlook"
$config = Join-Path $root "second-look.json"
$manifest = Join-Path $root "plugin\manifest.json"
$bundled = Join-Path $root "pipeline"

function Say($text) { Write-Host $text }
function Step($text) { Write-Host ""; Write-Host "== $text" -ForegroundColor Cyan }
function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}

if ($Uninstall) {
  if (Test-Path $lnk) { Remove-Item $lnk -Force; Say "autostart removed" }
  if (Test-Path $key) { Remove-Item $key -Recurse -Force; Say "secondlook:// link removed" }
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root "start-bridge.ps1") -Stop
  Say "Second Look is uninstalled from autostart. Your projects and this folder stay; delete them yourself if you want."
  return
}

# -- 0. what Second Look needs ---------------------------------------------------------------------------
Step "Checking what is installed"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  if ($CheckOnly) { Say "Node.js: not installed (the installer would install it)" }
  elseif (Get-Command winget -ErrorAction SilentlyContinue) {
    Say "Node.js is missing - installing it (this takes a minute)..."
    & winget install -e --id OpenJS.NodeJS.LTS --silent --accept-source-agreements --accept-package-agreements | Out-Null
    Refresh-Path
  }
  if (-not $CheckOnly -and -not (Get-Command node -ErrorAction SilentlyContinue)) {
    Say "Could not install Node.js by itself. Opening nodejs.org: install the LTS version, then run this installer again."
    Start-Process "https://nodejs.org/"
    exit 1
  }
}
if (Get-Command node -ErrorAction SilentlyContinue) { Say ("Node.js: " + (& node -v)) }

$claudeExe = ""
if (Get-Command node -ErrorAction SilentlyContinue) {
  Push-Location $root
  try { $claudeExe = (& node -e "const c=require('./bridge/claude');process.stdout.write(c.findClaude()||'')") } catch { $claudeExe = "" }
  Pop-Location
}
if ($claudeExe) { Say "Claude Code: found" }
else {
  Say "Claude Code: NOT FOUND. Second Look runs the audits with your own Claude Code."
  Say "  Install it (https://claude.com/claude-code), sign in with your Claude account, and turn on the Figma connector."
  Say "  You can finish this installer now and install Claude Code afterwards."
}

if ($CheckOnly) {
  Say ""
  if (Test-Path $config) { Say "Settings: $config" } else { Say "Settings: not yet (the installer would ask where to keep your projects)" }
  Say "Pipeline: $(if (Test-Path (Join-Path $bundled 'pipeline.config.json')) { $bundled } else { 'not bundled in this folder' })"
  return
}

if (-not (Test-Path (Join-Path $root "node_modules\ws"))) {
  Say "installing the bridge's dependencies..."
  Push-Location $root; & npm install --no-audit --no-fund | Out-Null; Pop-Location
}

# -- 1. where the projects are kept ------------------------------------------------------------------------
Step "Where to keep your projects"
$cfg = $null
if (Test-Path $config) { try { $cfg = Get-Content $config -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $cfg = $null } }
$have = $cfg -and $cfg.projectsDir
if ($ProjectsDir) { $dir = $ProjectsDir }
elseif ($have) { $dir = [string]$cfg.projectsDir; Say "kept as before: $dir" }
else {
  # Every project is a folder there: its settings, rules, findings, decisions, before/after pictures and the log.
  $dir = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "Second Look"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  try {
    Add-Type -AssemblyName System.Windows.Forms
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.Description = "Where should Second Look keep your projects? Each project is a folder with its findings, decisions, before/after pictures and log. Press OK to keep Documents\Second Look, or pick another folder."
    $dlg.SelectedPath = $dir
    $dlg.ShowNewFolderButton = $true
    if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK -and $dlg.SelectedPath) { $dir = $dlg.SelectedPath }
  } catch { Say "(no folder dialog here - using the default)" }
}
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Say "projects: $dir"

# second-look.json: the projects already connected stay; the pipeline is the one bundled with Second Look
$kits = @(); if ($cfg -and $cfg.kits) { $kits = @($cfg.kits) }
$template = ""
if ($cfg -and $cfg.templateKit) { $template = [string]$cfg.templateKit }
elseif (Test-Path (Join-Path $bundled "pipeline.config.json")) { $template = $bundled }
$out = [ordered]@{ kits = $kits; projectsDir = $dir }
if ($template) { $out.templateKit = $template }
$json = $out | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText($config, $json, (New-Object System.Text.UTF8Encoding($false)))

# -- 2. autostart ------------------------------------------------------------------------------------------
Step "Starting the bridge"
$sh = New-Object -ComObject WScript.Shell
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = $wscript
$s.Arguments = "`"$vbs`""
$s.WorkingDirectory = $root
$s.Description = "Starts the Second Look bridge (Figma plugin) in the background"
$s.Save()
Say "autostart: $lnk"

# -- 3. the secondlook://start link --------------------------------------------------------------------------
New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name "(default)" -Value "URL:Second Look"
New-ItemProperty -Path $key -Name "URL Protocol" -Value "" -PropertyType String -Force | Out-Null
New-Item -Path "$key\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path "$key\shell\open\command" -Name "(default)" -Value "`"$wscript`" `"$vbs`" `"%1`""
Say "link: secondlook://start"

# -- 4. start now, then the plugin for Figma -----------------------------------------------------------------
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root "start-bridge.ps1") -Restart
try { Set-Clipboard -Value $manifest } catch { }
Step "Last step - in Figma Desktop"
Say "1. Open any design file."
Say "2. Menu: Plugins > Development > Import plugin from manifest..."
Say "3. Paste the path (it is already copied - press Ctrl+V) and press Open:"
Say "   $manifest"
Say "4. Run Plugins > Development > Second Look, then New project."
Say ""
Say "Done. The bridge now starts by itself when you sign in to Windows."
try { Start-Process explorer.exe "/select,`"$manifest`"" } catch { }
