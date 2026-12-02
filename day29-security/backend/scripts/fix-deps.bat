@echo off
chcp 65001 >nul
rem Day 29: แก้ช่องโหว่ที่ govulncheck เจอ: ดึง image golang ล่าสุด (stdlib) + ขึ้น klauspost/compress เป็น v1.20.2 แล้ว tidy ผลลง notes\fix-*.txt
cd /d "%~dp0.."
set OUT=%CD%\notes
del "%OUT%\fix-done.txt" >nul 2>&1
docker pull golang:1.26 > "%OUT%\fix-1-pull.txt" 2>&1
docker run --rm -v "%CD%:/src" -v day29-go-mod:/go/pkg/mod -v day29-go-build:/root/.cache/go-build -w /src golang:1.26 sh -c "go version && go get github.com/klauspost/compress@v1.20.2 && go mod tidy && grep klauspost go.mod" > "%OUT%\fix-2-get.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\fix-2-get.txt"
echo done > "%OUT%\fix-done.txt"
