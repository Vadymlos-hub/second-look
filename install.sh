#!/bin/bash
# Second Look: one-time setup on a Mac, for the current user only (no administrator password).
# Easiest: double-click "Install Second Look.command" next to this file. Or in Terminal:
#   bash install.sh                        set up and start the bridge
#   bash install.sh --projects <folder>    the same, without the folder question
#   bash install.sh --check                only check what is installed, change nothing
#   bash install.sh --uninstall            remove the autostart and stop the bridge (your projects stay)
# What it sets up:
#   0. Node.js if it is missing (Homebrew), checks that Claude Code is installed.
#   1. Where your projects are kept (you choose; ~/Documents/Second Look by default) -> second-look.json.
#   2. Autostart: a LaunchAgent starts the bridge when you log in and starts it again if it ever stops.
#   3. The bridge itself, now; then it copies the plugin's manifest path for Figma.
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
LABEL="com.secondlook.bridge"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
CONFIG="$ROOT/second-look.json"
MANIFEST="$ROOT/plugin/manifest.json"
# a double-clicked script does not read your shell profile: the usual homes of node and claude, by hand
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.claude/local:$HOME/.npm-global/bin:$PATH"

CHECK=0; UNINSTALL=0; PROJECTS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --check) CHECK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --projects) shift; PROJECTS="${1:-}" ;;
  esac
  shift
done
say() { echo "$1"; }
step() { echo ""; echo "== $1"; }

if [ "$UNINSTALL" = 1 ]; then
  launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null
  rm -f "$PLIST"
  say "Second Look is removed from autostart and stopped. Your projects and this folder stay; delete them yourself if you want."
  exit 0
fi

# the files came from the internet: macOS would ask about each of them — this folder is yours now
xattr -dr com.apple.quarantine "$ROOT" 2>/dev/null

# -- 0. what Second Look needs --------------------------------------------------------------------------
step "Checking what is installed"
if ! command -v node >/dev/null 2>&1; then
  if [ "$CHECK" = 1 ]; then say "Node.js: not installed (the installer would install it)"
  elif command -v brew >/dev/null 2>&1; then
    say "Node.js is missing - installing it with Homebrew (this takes a minute)..."
    brew install node >/dev/null
  fi
  if [ "$CHECK" = 0 ] && ! command -v node >/dev/null 2>&1; then
    say "Could not install Node.js by itself. Opening nodejs.org: install the LTS version, then run this installer again."
    open "https://nodejs.org/"
    exit 1
  fi
fi
command -v node >/dev/null 2>&1 && say "Node.js: $(node -v)"
NODE="$(command -v node || true)"

CLAUDE=""
[ -n "$NODE" ] && CLAUDE="$(cd "$ROOT" && node -e "process.stdout.write(require('./bridge/claude').findClaude()||'')" 2>/dev/null)"
if [ -n "$CLAUDE" ]; then say "Claude Code: found"
else
  say "Claude Code: NOT FOUND. Second Look runs the audits with your own Claude Code."
  say "  Install it (https://claude.com/claude-code), sign in with your Claude account, and turn on the Figma connector."
  say "  You can finish this installer now and install Claude Code afterwards."
fi

if [ "$CHECK" = 1 ]; then
  echo ""
  [ -f "$CONFIG" ] && say "Settings: $CONFIG" || say "Settings: not yet (the installer would ask where to keep your projects)"
  [ -f "$ROOT/pipeline/pipeline.config.json" ] && say "Pipeline: $ROOT/pipeline" || say "Pipeline: not bundled in this folder"
  exit 0
fi

if [ ! -d "$ROOT/node_modules/ws" ]; then
  say "installing the bridge's dependencies..."
  (cd "$ROOT" && npm install --no-audit --no-fund >/dev/null)
fi

# -- 1. where the projects are kept ------------------------------------------------------------------------
step "Where to keep your projects"
HAVE="$(node -e "try{const c=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));process.stdout.write(c.projectsDir||'')}catch(e){}" "$CONFIG")"
if [ -n "$PROJECTS" ]; then DIR="$PROJECTS"
elif [ -n "$HAVE" ]; then DIR="$HAVE"; say "kept as before: $DIR"
else
  # Every project is a folder there: its settings, rules, findings, decisions, before/after pictures and the log.
  DIR="$HOME/Documents/Second Look"
  mkdir -p "$DIR"
  PICKED="$(osascript -e "POSIX path of (choose folder with prompt \"Where should Second Look keep your projects? Each project is a folder with its findings, decisions, before/after pictures and log. Choose to keep Documents/Second Look, or pick another folder.\" default location (POSIX file \"$DIR\"))" 2>/dev/null)"
  [ -n "$PICKED" ] && DIR="${PICKED%/}"
fi
mkdir -p "$DIR"
say "projects: $DIR"
# second-look.json: the projects already connected stay; the pipeline is the one bundled with Second Look
node -e "
const fs=require('fs'),path=require('path');const [file,dir,root]=process.argv.slice(1);
let c={};try{c=JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){}
const out={kits:c.kits||[],projectsDir:dir};
const bundled=path.join(root,'pipeline');
if(c.templateKit) out.templateKit=c.templateKit; else if(fs.existsSync(path.join(bundled,'pipeline.config.json'))) out.templateKit=bundled;
fs.writeFileSync(file,JSON.stringify(out,null,2)+'\n');" "$CONFIG" "$DIR" "$ROOT"

# -- 2. autostart: a LaunchAgent (kept alive; its PATH has node and claude) -----------------------------------
step "Starting the bridge"
AGENT_PATH="$(dirname "$NODE")"
[ -n "$CLAUDE" ] && AGENT_PATH="$AGENT_PATH:$(dirname "$CLAUDE")"
AGENT_PATH="$AGENT_PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
mkdir -p "$HOME/Library/LaunchAgents"
xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }
cat > "$PLIST" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$(xml "$NODE")</string><string>$(xml "$ROOT/bridge/server.js")</string></array>
  <key>WorkingDirectory</key><string>$(xml "$ROOT")</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$(xml "$AGENT_PATH")</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$(xml "$ROOT/bridge.out.log")</string>
  <key>StandardErrorPath</key><string>$(xml "$ROOT/bridge.err.log")</string>
</dict>
</plist>
PLISTEOF
launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null
launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl load -w "$PLIST"
say "autostart: $PLIST"
sleep 2
if curl -s -o /dev/null "http://localhost:8791/" ; then say "the bridge runs on http://localhost:8791"
else say "the bridge did not answer yet - see $ROOT/bridge.err.log"; tail -n 20 "$ROOT/bridge.err.log" 2>/dev/null; fi

# -- 3. the plugin for Figma -----------------------------------------------------------------------------
printf '%s' "$MANIFEST" | pbcopy
step "Last step - in Figma Desktop"
say "1. Open any design file."
say "2. Menu: Plugins > Development > Import plugin from manifest..."
say "3. In the file window press Cmd+Shift+G, paste the path (it is already copied - Cmd+V), press Enter, then Open:"
say "   $MANIFEST"
say "4. Run Plugins > Development > Second Look, then New project."
say ""
say "Done. The bridge now starts by itself when you log in."
open -R "$MANIFEST"
