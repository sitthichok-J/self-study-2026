@echo off
chcp 65001 >nul
cd /d "%~dp0claim-list-ng"
set OUT=%~dp0notes\real-run
set BACKEND_URL=http://localhost:8080
call npm run e2e:real > "%OUT%\5-e2e-real.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\5-e2e-real.txt"
echo done > "%OUT%\97-e2e-done.txt"
echo Finished. Log: notes\real-run\5-e2e-real.txt
pause
