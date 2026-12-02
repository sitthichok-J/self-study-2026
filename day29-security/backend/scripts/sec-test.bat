@echo off
chcp 65001 >nul
rem Day 29: gofmt -l + go vet + go test + เทสต์ static (python) ใน Docker ผลลง notes\t-*.txt  หน้าต่างปิดเอง
cd /d "%~dp0.."
set OUT=%CD%\notes
set GO=docker run --rm -v "%CD%:/src" -v day29-go-mod:/go/pkg/mod -v day29-go-build:/root/.cache/go-build -w /src golang:1.26
del "%OUT%\t-done.txt" >nul 2>&1
%GO% gofmt -w internal cmd > nul 2>&1
%GO% gofmt -l . > "%OUT%\t-1-gofmt.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\t-1-gofmt.txt"
%GO% go vet ./... > "%OUT%\t-2-vet.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\t-2-vet.txt"
%GO% go test -count=1 -v ./... > "%OUT%\t-3-test-verbose.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\t-3-test-verbose.txt"
%GO% go test -count=1 ./... > "%OUT%\t-4-test.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\t-4-test.txt"
docker run --rm -v "%CD%:/src" -w /src python:3.12-alpine sh -c "pip install -q pyyaml && python -m unittest discover -s tests -v" > "%OUT%\t-5-static.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\t-5-static.txt"
echo done > "%OUT%\t-done.txt"
