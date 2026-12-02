@echo off
chcp 65001 >nul
rem Day 28: ดึง client_golang + OpenTelemetry SDK, จัดรูปโค้ด, vet, เทสต์ ทั้งหมดใน Docker (ไม่ต้องมี Go บนเครื่อง)
rem ผลทุกขั้นเขียนลง notes\sdk-*.txt แล้วดูได้โดยไม่ต้องคัดลอกหน้าจอ
cd /d "%~dp0.."
set OUT=%CD%\notes
set GO=docker run --rm -v "%CD%:/src" -v day28-go-mod:/go/pkg/mod -v day28-go-build:/root/.cache/go-build -w /src golang:1.26

echo [1/5] go get SDK ...
%GO% sh -c "go get github.com/prometheus/client_golang@latest github.com/prometheus/client_model@latest github.com/prometheus/common@latest go.opentelemetry.io/otel@latest go.opentelemetry.io/otel/sdk@latest go.opentelemetry.io/otel/trace@latest go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp@latest" > "%OUT%\sdk-1-get.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\sdk-1-get.txt"

echo [2/5] go mod tidy ...
%GO% go mod tidy > "%OUT%\sdk-2-tidy.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\sdk-2-tidy.txt"

echo [3/5] gofmt ...
%GO% sh -c "gofmt -l . ; echo ---writing--- ; gofmt -w internal cmd ; gofmt -l ." > "%OUT%\sdk-3-gofmt.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\sdk-3-gofmt.txt"

echo [4/5] go vet ...
%GO% go vet ./... > "%OUT%\sdk-4-vet.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\sdk-4-vet.txt"

echo [5/5] go test ...
%GO% go test -count=1 ./... > "%OUT%\sdk-5-test.txt" 2>&1
echo exit=%ERRORLEVEL% >> "%OUT%\sdk-5-test.txt"

copy /y go.mod "%OUT%\sdk-go.mod.txt" >nul
echo done > "%OUT%\sdk-done.txt"
echo Finished. ดูผลที่ notes\sdk-*.txt
pause
