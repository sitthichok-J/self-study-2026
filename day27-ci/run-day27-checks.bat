@echo off
chcp 65001 >nul
cd /d "%~dp0"
set OUT=%~dp0notes
call npm ci > "%OUT%\npm-ci.txt" 2>&1
call npm test > "%OUT%\npm-test.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\npm-test.txt"
call node check-workflows.mjs .. > "%OUT%\check-all.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\check-all.txt"
echo done > "%OUT%\done.txt"
echo Finished. Logs in notes\
pause
