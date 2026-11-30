@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set OUT=%~dp0notes\real-run
if not exist "%OUT%" mkdir "%OUT%"
set BACKEND_URL=http://localhost:8080
echo Day 26 real backend checks > "%OUT%\00-start.txt"
date /t >> "%OUT%\00-start.txt" & time /t >> "%OUT%\00-start.txt"
node -v >> "%OUT%\00-start.txt" 2>&1
call npm -v >> "%OUT%\00-start.txt" 2>&1
echo [1/5] contract-check vs real backend
node mock-api\contract-check.mjs http://localhost:8080 --target=real --out=notes\contract-results-real.md > "%OUT%\1-contract.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\1-contract.txt"
cd claim-list-ng
if not exist node_modules (
  echo [2/5] npm ci
  call npm ci > "%OUT%\2-npm-ci.txt" 2>&1
  echo exit=%ERRORLEVEL% >> "%OUT%\2-npm-ci.txt"
)
echo [3/5] playwright install chromium
call npx playwright install chromium > "%OUT%\3-playwright-install.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\3-playwright-install.txt"
echo [4/5] build
call npm run build > "%OUT%\4-build.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\4-build.txt"
echo [5/5] e2e real
call npm run e2e:real > "%OUT%\5-e2e-real.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\5-e2e-real.txt"
echo done > "%OUT%\99-done.txt"
echo.
echo Finished. Logs in notes\real-run
pause
