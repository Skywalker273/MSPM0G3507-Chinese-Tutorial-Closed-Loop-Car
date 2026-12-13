@echo off
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0server.mjs" --open
pause
