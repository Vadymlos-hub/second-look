#!/bin/bash
# Start the Second Look bridge on a Mac (does nothing if it already runs).
#   bash start-bridge.sh            start
#   bash start-bridge.sh --restart  stop it and start again (after an update)
#   bash start-bridge.sh --stop     stop it (the LaunchAgent starts it again at the next login)
ROOT="$(cd "$(dirname "$0")" && pwd)"
LABEL="com.secondlook.bridge"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
up() { curl -s -o /dev/null "http://localhost:8791/"; }
case "${1:-}" in
  --stop)
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || pkill -f "$ROOT/bridge/server.js"
    echo "stopped"; exit 0 ;;
  --restart)
    if [ -f "$PLIST" ]; then launchctl kickstart -k "gui/$(id -u)/$LABEL" 2>/dev/null || { launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null; launchctl bootstrap "gui/$(id -u)" "$PLIST"; }
    else pkill -f "$ROOT/bridge/server.js"; sleep 1; fi ;;
esac
if ! up; then
  if [ -f "$PLIST" ]; then
    launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl kickstart "gui/$(id -u)/$LABEL" 2>/dev/null
  else
    (cd "$ROOT" && nohup node bridge/server.js >> bridge.out.log 2>> bridge.err.log &)
  fi
  sleep 2
fi
if up; then echo "Second Look bridge runs on http://localhost:8791"; echo "In Figma Desktop: Plugins > Development > Second Look"
else echo "the bridge did not start, see $ROOT/bridge.err.log"; tail -n 20 "$ROOT/bridge.err.log" 2>/dev/null; fi
