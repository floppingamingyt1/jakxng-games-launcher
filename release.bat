@echo off
rem Jakxng Games Launcher - one-step release. Double-click it (or run: release.bat --check)
rem Needs Node. Uses the portable one in C:\jakxng\node if it is there.
cd /d "%~dp0"
set "NODE=node"
if exist "C:\jakxng\node\node.exe" set "NODE=C:\jakxng\node\node.exe"
"%NODE%" tools\release.js %*
echo.
pause
