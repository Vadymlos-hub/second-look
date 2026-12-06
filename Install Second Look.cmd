@echo off
rem Double-click: installs Second Look for this Windows user (no administrator rights) and starts it.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
echo.
pause
