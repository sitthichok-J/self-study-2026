# Backend (Day 29) — ดู `../README.md` สำหรับผลรวมของวัน

Claim Tracker Lite (Go + Postgres + Valkey + Kafka) ต่อจาก Day 28 ที่ใช้ `prometheus/client_golang` กับ OpenTelemetry SDK แทน obs ที่เขียนเองด้วย stdlib ของ Day 10
(ประวัติการย้ายจาก stdlib ไป SDK ดูที่ `day28-observability-sdk/README.md`) Day 29 เพิ่ม: rate limit (`internal/adapter/http/ratelimit.go`), config `RATE_LIMIT_RPS` / `RATE_LIMIT_BURST`, `MaxHeaderBytes`, metric `rate_limited_total`, ขึ้น `klauspost/compress` v1.20.2 กับ Go 1.26.11 ตามที่ govulncheck เจอ

- ความปลอดภัยทั้งระบบ: `SECURITY.md`
- สคริปต์: `scripts/` (ดูตารางรันใน `../README.md`)
- ผล: `notes/`
