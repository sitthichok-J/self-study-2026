@echo off
chcp 65001 >nul
cd /d "%~dp0.."
set OUT=%CD%\notes
del "%OUT%\mutations-done.txt" >nul 2>&1
docker run --rm -v "%CD%:/src" -v day28-go-mod:/go/pkg/mod -v day28-go-build:/root/.cache/go-build -w /src golang:1.26 bash /src/scripts/mutations.sh > "%OUT%\mutations-console.txt" 2>&1
echo done > "%OUT%\mutations-done.txt"
