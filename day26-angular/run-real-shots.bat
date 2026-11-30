@echo off
chcp 65001 >nul
cd /d "%~dp0"
set BACKEND_URL=http://localhost:8080
set PORT=4311
start "ssr-4311" /min cmd /c "cd /d %~dp0claim-list-ng && node dist\claim-list-ng\server\server.mjs"
timeout /t 6 /nobreak >nul
node notes\app-screenshots.mjs notes\real-run\shots > notes\real-run\6-shots-log.txt 2>&1
echo exit=%ERRORLEVEL% >> notes\real-run\6-shots-log.txt
taskkill /fi "WINDOWTITLE eq ssr-4311*" /f >nul 2>&1
echo done > notes\real-run\96-shots-done.txt
echo Finished.
pause
