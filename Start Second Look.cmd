@echo off
rem Double-click: starts the Second Look bridge in the background (if it is not running yet).
wscript.exe "%~dp0bridge\start-hidden.vbs"
echo Second Look bridge is starting. The plugin connects in a few seconds.
timeout /t 3 >nul
