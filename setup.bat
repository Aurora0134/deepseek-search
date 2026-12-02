@echo off
rem setup.bat - cmd entry point for the deepseek-search setup script.
rem Forwards to the PowerShell script next to this file.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
