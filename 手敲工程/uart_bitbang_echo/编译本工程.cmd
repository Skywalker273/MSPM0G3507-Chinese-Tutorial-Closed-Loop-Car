@echo off
"%~dp0..\..\runtime\node.exe" "%~dp0..\..\scripts\build_firmware.mjs" uart_bitbang_echo
pause
