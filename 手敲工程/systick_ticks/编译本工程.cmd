@echo off
"%~dp0..\..\runtime\node.exe" "%~dp0..\..\scripts\build_firmware.mjs" systick_ticks
pause
