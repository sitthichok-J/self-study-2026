@echo off
chcp 65001 >nul
rem Day 29: govulncheck (source + binary) และ gitleaks ผลลง notes\vuln-*.txt  หน้าต่างปิดเอง
cd /d "%~dp0.."
set OUT=%CD%\notes
del "%OUT%\vuln-done.txt" >nul 2>&1
docker run --rm -v "%CD%:/src" -v day29-go-mod:/go/pkg/mod -v day29-go-build:/root/.cache/go-build -w /src golang:1.26 sh -c "go version && go install golang.org/x/vuln/cmd/govulncheck@latest && govulncheck -version ; govulncheck ./... ; echo ---- binary ---- ; go build -o /tmp/api ./cmd/api ; govulncheck -mode=binary /tmp/api" > "%OUT%\vuln-1-govulncheck.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\vuln-1-govulncheck.txt"
docker run --rm -v "%CD%:/repo" zricethezav/gitleaks:latest detect --source /repo --no-git --redact -v > "%OUT%\vuln-2-gitleaks.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\vuln-2-gitleaks.txt"
echo done > "%OUT%\vuln-done.txt"
