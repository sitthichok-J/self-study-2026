@echo off
chcp 65001 >nul
rem Day 29 (web): npm ci, ng test, npm audit, build, e2e (Playwright) ผลลง notes\w-*.txt  หน้าต่างปิดเอง
cd /d "%~dp0.."
set OUT=%CD%\notes
del "%OUT%\w-done.txt" >nul 2>&1
call npm ci --no-fund > "%OUT%\w-1-npm-ci.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\w-1-npm-ci.txt"
call npm audit > "%OUT%\w-2-audit.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\w-2-audit.txt"
call npm audit --json > "%OUT%\w-2-audit.json" 2>&1
call npx ng test --watch=false > "%OUT%\w-3-ng-test.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\w-3-ng-test.txt"
call npx ng build > "%OUT%\w-4-build.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\w-4-build.txt"
call npx playwright install chromium > "%OUT%\w-5-pw-install.txt" 2>&1
set CI=1
call npx playwright test > "%OUT%\w-6-e2e.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\w-6-e2e.txt"
echo done > "%OUT%\w-done.txt"
