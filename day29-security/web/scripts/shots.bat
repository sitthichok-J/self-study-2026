@echo off
chcp 65001 >nul
cd /d "%~dp0.."
call node scripts\shots.mjs > "%CD%\notes\w-7-shots.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%CD%\notes\w-7-shots.txt"
echo done > "%CD%\notes\shots-done.txt"
