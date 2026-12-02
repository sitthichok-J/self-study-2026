@echo off
chcp 65001 >nul
rem Day 29 (web): รัน e2e (Playwright) อย่างเดียว ต้องมี dist\ แล้ว (build ใน VM เพราะ C:\Users\ASUS\.pnp.cjs ทำให้ ng build บน Windows ล้ม)
cd /d "%~dp0.."
set OUT=%CD%\notes
del "%OUT%\e-done.txt" >nul 2>&1
set CI=1
call npx playwright test > "%OUT%\w-6-e2e.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\w-6-e2e.txt"
echo done > "%OUT%\e-done.txt"
