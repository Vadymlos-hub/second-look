#!/bin/bash
# Double-click on a Mac: installs Second Look for this user and starts it.
cd "$(dirname "$0")" && bash ./install.sh
echo
read -n 1 -s -r -p "Press any key to close this window."
