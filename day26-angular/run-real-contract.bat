@echo off
chcp 65001 >nul
cd /d "%~dp0"
set OUT=%~dp0notes\real-run
if not exist "%OUT%" mkdir "%OUT%"
node mock-api\contract-check.mjs http://localhost:8080 --target=real --out=notes\contract-results-real.md > "%OUT%\1-contract.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\1-contract.txt"
echo done > "%OUT%\98-contract-done.txt"
echo Finished. Log: notes\real-run\1-contract.txt
pause
