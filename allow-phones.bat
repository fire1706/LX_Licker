@echo off
rem Opens the Windows firewall so phones can reach the Kicker app (asks for admin rights).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0allow-phones.ps1"
