@echo off
chcp 65001 >nul
del "%~dp0..\notes\run-done.txt" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-all.ps1" -Keep -NoPause
echo done > "%~dp0..\notes\run-done.txt"
