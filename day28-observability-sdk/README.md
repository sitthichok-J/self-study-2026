# Day 28 — Observability ด้วย SDK จริง (client_golang + OpenTelemetry)

ต่อจาก `day10-observability-security` (Claim Tracker Lite: Go + Postgres + Valkey + Kafka) ข้อมูลทั้งหมดเป็นข้อมูลสมมติ

Day 10 เขียน metrics กับ trace เองด้วย stdlib เพราะตอนนั้นดึง Go module ไม่ได้ วันนี้เปลี่ยนไส้ใน `internal/obs` ไปใช้ของจริง คือ `prometheus/client_golang` กับ OpenTelemetry SDK
ส่วนที่เรียกใช้จากข้างนอก (`obs.Start`, `obs.M().ClaimsSubmitted.Inc(...)`, `obs.HTTP`) คงหน้าตาเดิม จึงไม่ต้องแก้ service, handler และ cmd (แก้แค่ import path ของโฟลเดอร์ใหม่)

## ต้องอ่านก่อน: สถานะการตรวจ

| ส่วน | สถานะ |
|---|---|
| `go test ./...` | ผ่านหมด 114 เทสต์ (รวม subtest 158) รันใน Docker `golang:1.26` ผลอยู่ `notes/t-3-test-verbose.txt` |
| `gofmt -l` / `go vet` | สะอาดทั้งคู่ (`notes/t-1-gofmt.txt`, `t-2-vet.txt`) |
| baseline snapshot | ผ่าน โดยแก้ไฟล์ baseline 3 จุดที่ตั้งใจ (ดูหัวข้อ baseline) |
| ทำให้พังจงใจ | 22 จุด จับได้ 22 (รอบแรกรอด 1 จุด ดูหัวข้อ mutation) `notes/mutations.txt` |
| เทสต์ static (python 33 ข้อ) | ผ่าน รันภายใน `run-all` |
| `scripts/run-all.ps1` บน Docker จริง | **รันแล้ว รอบที่ 2 ผ่าน 61/61** (รอบแรก 54 ผ่าน 7 ล้ม เพราะบั๊ก endpoint ด้านล่าง) `notes/run-results.md` |
| Prometheus / Jaeger / Grafana | ขึ้นจริง เห็นข้อมูลจาก SDK ใหม่ รูปอยู่ `notes/screenshots/` ดู Grafana แค่ 2 ภาพ ไม่ได้ไล่ทุก panel |
| รันบน cloud | **ไม่ได้** เครื่อง cloud ดึง Go module ไม่ได้ ทุกอย่างรันบนเครื่อง Windows ผ่าน Docker (ผ่านสคริปต์ `scripts/sdk-setup.bat`, `sdk-test.bat`, `mutations.bat`, `real-run.bat`) |
| govulncheck / Trivy กับ dependency ชุดใหม่ | **ยังไม่ได้รัน** (ตั้งใจไว้ทำใน Day 29) ใช้เวอร์ชัน latest ณ 2 ธ.ค. 2026 ตามด้านล่าง |

เวอร์ชันที่ `go get @latest` ได้: client_golang v1.25.0, otel v1.47.0 (sdk, trace, otlptracehttp), prometheus/common v0.74.0 ดู `go.mod`

## เปลี่ยนอะไรจาก Day 10

| เรื่อง | Day 10 (เขียนเอง) | Day 28 |
|---|---|---|
| metrics | `Registry`, counter, histogram, ตัวพิมพ์ text format | `prometheus.Registry` + `promhttp.HandlerFor` (มี wrapper บาง ๆ ให้เรียก `Inc(label...)` / `Observe(v, label...)` เหมือนเดิม) |
| metric ของ runtime | gauge เขียนเอง 2 ตัว (`go_goroutines`, `go_heap_alloc_bytes`) | `GoCollector` + `ProcessCollector` มาตรฐาน ได้ `go_memstats_*`, `go_gc_*`, `process_*` เพิ่มมาก |
| trace | tracer, span, id, ตัวส่ง OTLP JSON เขียนเอง | OpenTelemetry SDK: `TracerProvider`, `BatchSpanProcessor`, `otlptracehttp` (protobuf) |
| ส่งต่อ trace | parse `traceparent` เอง | `propagation.TraceContext` |
| sampling | ทำเอง: ตามธง sampled ของพ่อ, trace ใหม่ sample ทุกอัน | `ParentBased(AlwaysSample)` ของ SDK พฤติกรรมเดียวกัน (ต้นทางบอก flag 00 จะไม่ส่ง มีเทสต์) แต่ปรับเปลี่ยนได้ผ่าน option ของ SDK |
| log | slog JSON + `trace_id`/`span_id`/`request_id` | เหมือนเดิม แต่ id อ่านจาก span context ของ OTel |
| โค้ด `internal/obs` (ไม่รวมเทสต์) | 1,096 บรรทัด | 787 บรรทัด |

dashboard เปลี่ยน 2 จุด: query heap จาก `go_heap_alloc_bytes` เป็น `go_memstats_heap_alloc_bytes` และตัดเส้น `trace_spans_dropped_total` ออกจาก panel Trace export (ดูหัวข้อสิ่งที่เสียไป)

## สิ่งที่เสียไปหรือเปลี่ยนพฤติกรรม

- **`trace_spans_dropped_total` หายไป** BatchSpanProcessor ของ SDK ทิ้ง span เงียบ ๆ เมื่อคิวเต็ม และไม่มี hook ให้นับ ถ้าคงชื่อนี้ไว้ จะอ่านได้ 0 ตลอดทั้งที่ทิ้งอยู่ จึงเอาออก (มีเทสต์ยืนยันว่า metric นี้ต้องไม่มี) เหลือ `trace_export_total{result}` ซึ่งนับต่อครั้งที่ส่ง ไม่ใช่ต่อ span
- **family ที่ยังไม่มี series ไม่โผล่ใน `/metrics`** client_golang ไม่พิมพ์ label-vector ที่ยังไม่เคยมี series ต่างจากตัวเขียนเองของ Day 10 ที่พิมพ์ `# TYPE` ให้ ผลคือ `http_requests_total`, `http_request_duration_seconds`, `auth_failures_total` ไม่มีจนกว่าจะมี request แรก ไม่กระทบ alert เพราะ alert ดู series ไม่ใช่บรรทัด TYPE แต่ baseline เดิมจับต่าง (แก้ให้อ่านจาก registry หลังมี traffic)
- **ชื่อ metric heap เปลี่ยน** ตามมาตรฐานของ collector
- span error: `SetError` ยังเก็บเฉพาะข้อความเป็น status description เหมือนเดิม ไม่ใช้ `RecordError` เพราะจะเพิ่ม event ที่พ่วงข้อความ error ไปกับ span อีกชั้น

## บั๊กที่การรันจริงเจอ (เทสต์ในหน่วยไม่เห็น)

รอบแรกของ `run-all` ได้ 54/61 trace ไม่ถึง Jaeger เลย `trace_export_total{result="error"}` = 10, `ok` = 0
สาเหตุ: `otlptracehttp.WithEndpointURL("http://jaeger:4318")` ส่ง POST ไป `/` ตรง ๆ ไม่ได้เติม `/v1/traces` Jaeger ตอบ 404
แก้ใน `internal/obs/otlp.go` ด้วย `normalizeEndpoint` (เติม `/v1/traces` เมื่อ endpoint ไม่มี path, ปฏิเสธ endpoint ที่ไม่มี scheme/host) และเพิ่มเทสต์:

- `TestNormalizeEndpoint` ตารางเคสถูกและผิด
- `TestSetupTracingPostsSpansToV1Traces` เปิด `httptest` server เป็น collector แล้วเช็กว่ารับ `POST /v1/traces` แบบ `application/x-protobuf` และ `trace_export_total{ok}` ขึ้น

ผลของ endpoint ที่ผิดรูป (`://not a url`): SDK ไม่ได้คืน error ตอนสร้าง exporter แต่ log แล้วใช้ค่า default `https://localhost:4318` แทน เทสต์ตอนแรกผ่านทั้งที่ควรล้ม เพราะดูแค่ว่า service ยังเริ่มได้ ตอนนี้ตรวจ endpoint เองก่อนสร้าง exporter
รายละเอียดรอบแรกอยู่ `notes/run-results-run1-before-fix.md` (จดจากผลที่อ่านไว้ ไฟล์ต้นฉบับถูกเขียนทับ)

บทเรียน: counter `trace_export_total{result}` ที่เพิ่มมาเองบอกได้ทันทีว่าฝั่งส่งพัง ไม่ใช่ฝั่งรับว่าง และในเทสต์ควรมี collector ปลอมที่เช็ก path จริงตั้งแต่แรก

## baseline

`testdata/baseline.json` ถูกคัดลอกจาก Day 10 แล้วแก้ 3 อย่างที่ตั้งใจ (ที่เหลือ: security, http, jwt, limits, transitions ตรงเดิมทุกตัวอักษร)

1. ตัด `go_goroutines`, `go_heap_alloc_bytes` ออกจาก `metric_families` ทั้งสองมาจาก collector มาตรฐานซึ่งรายการเปลี่ยนตามเวอร์ชัน Go แล้วเพิ่มหัวข้อ `runtime_metrics_used_by_dashboard` ที่เช็กเฉพาะ 2 ตัวที่ dashboard ใช้ (`go_goroutines`, `go_memstats_heap_alloc_bytes`)
2. ตัด `trace_spans_dropped_total` ตามด้านบน
3. เทสต์อ่าน family จาก registry หลังมี traffic (`obs.M()`) แทน `NewMetrics()` เปล่า ๆ เพราะ family ที่ยังว่างไม่โผล่

ขั้นตอนที่ทำ: แก้ไฟล์ baseline และโค้ดด้วยมือโดยไม่รัน `-update` แล้วรันเทสต์ดูว่า diff เหลือเฉพาะ 3 family ที่หาย (`auth_failures_total`, `http_request_duration_seconds`, `http_requests_total`) ซึ่งตรงกับข้อ 3 จึงแก้เทสต์ ไม่ได้อัป baseline ให้เทสต์ผ่านเฉย ๆ

## mutation (แก้โค้ดให้พังจงใจ)

`scripts/mutations.sh` รันใน container: ก๊อปโค้ด แก้ 1 จุด รัน `go test` ของ 4 แพ็กเกจที่เกี่ยวข้อง ดูว่าล้มไหม ผล 22/22 จับได้ ดู `notes/mutations.txt`
ครอบคลุม: kind ของ span, parent id, status error, sampled flag, traceparent, `service.name`, request id, trace_id ใน log, redact ของ log, route label, in-flight gauge, ชื่อ metric, series เริ่มที่ 0, collector ของ runtime, ตัวนับ export (ok/error), error ของ exporter, `/metrics` path, endpoint (เติม path, ตรวจ scheme)

รอบแรกรอด 1 จุด: สลับ ok/error ในตัวนับ export เทสต์เรียก export ล้ม 1 ครั้ง สำเร็จ 1 ครั้ง สลับกันแล้วผลเท่าเดิม แก้เป็นล้ม 2 ครั้ง สำเร็จ 1 ครั้งแล้วจับได้ (ผลรอบแรกเก็บไว้ที่ `notes/mutations-round1.txt`)

## เรื่อง gofmt FAIL ที่ค้างมาตั้งแต่ Day 8

ตอนรัน `gofmt -l` ครั้งแรกในโฟลเดอร์นี้ ได้รายชื่อ 27 ไฟล์ รวมไฟล์ที่ไม่ได้แตะ (เช่น `internal/domain/claim.go`) ไฟล์เหล่านั้นเป็น CRLF (143 บรรทัดมี `\r` ใน Day 10) หลัง `gofmt -w` กลายเป็น LF แล้ว `gofmt -l` ว่าง
นี่ยืนยันสมมติฐานของ Day 8 ว่า gofmt FAIL มาจาก line ending ไม่ใช่โค้ดผิดรูป ไฟล์ใน Day 8 ยังเป็น CRLF อยู่ (ไม่ได้แก้) ทางแก้ถาวรคือ `.gitattributes` กำหนด `*.go text eol=lf` ยังไม่ได้ทำ

## ยังไม่ได้ทำ

- ยังไม่ใช้ auto-instrument (otelhttp, tracer ของ pgx, instrument ของ kafka-go) span ของ repo/cache/outbox/consume ยังสร้างเองที่ชั้น service
- ไม่ได้ใช้ OTel metrics SDK เลือก client_golang อย่างเดียว ยังไม่มี exemplar ที่เชื่อม metric กับ trace
- sampling เป็นค่า default (sample ทุก request ที่ไม่มีพ่อบอกให้ข้าม) ยังไม่ทำ sampling ตามสัดส่วน
- ยังไม่มี metric ของ Kafka consumer lag
- manifest ของ Day 14/15 (kind) ยังชี้ image ของ Day 10 ยังไม่ย้ายไปใช้ image ใหม่ และ `OTLP_ENDPOINT` ใน k8s ยังว่าง
- `auth_failures_total` ยังไม่นับ login ผิดของ service auth (Day 11) เพราะ service นั้นอยู่คนละโฟลเดอร์
- ดู Grafana ด้วยตาแค่ 2 ภาพ (overview ด้านบน และ panel heap) ไม่ได้ไล่ครบ 16 panel
- ยังไม่ได้ push ขึ้น GitHub จึงยังไม่มีผล workflow ของ Day 28 (ไม่ได้เพิ่ม workflow ใหม่)

## โครง

```
internal/obs/        metrics.go (wrapper บน client_golang), app.go (ชุด metric ของแอป), trace.go (wrapper บน OTel SDK + MemExporter สำหรับเทสต์),
                     otlp.go (exporter + normalizeEndpoint), setup.go, middleware.go, logging.go
scripts/             run-all.ps1 (+ ขั้นใหม่ 4 ข้อของ Day 28), sdk-setup.bat, sdk-test.bat, mutations.sh/.bat, real-run.bat
notes/               run-results.md (รอบที่ 2, 61/61), run-results-run1-before-fix.md, mutations*.txt, t-*.txt (gofmt/vet/test), sdk-*.txt (go get/tidy), screenshots/
deploy/, tests/, migrations/, docker-compose.yml, SECURITY.md   คัดลอกจาก Day 10 (แก้ชื่อโปรเจกต์ใน compose, dashboard 2 จุด, test_infra.py 2 จุด)
```

ขั้นใหม่ใน `run-all.ps1`: go collector และ process collector มีทั้ง api/worker, `trace_export_total{ok}` >= 1, span kind ครบ server/producer/consumer

## รัน

ต้องมี Docker Desktop เปิดอยู่ ไม่ต้องติดตั้ง Go บนเครื่อง ถ้ามี stack ของวันอื่นจองพอร์ต 8080, 9091, 16686, 3001 อยู่ให้หยุดก่อน

```
scripts\sdk-setup.bat     # go get + tidy + gofmt -w + vet + test ครั้งแรก (มี pause ท้ายไฟล์)
scripts\sdk-test.bat      # gofmt -l, vet, test (ไม่ pause) ผลลง notes\t-*.txt
scripts\mutations.bat     # ทำให้พัง 22 จุด ผลลง notes\mutations.txt
scripts\real-run.bat      # ยก stack จริง 61 ขั้น ปล่อย stack ไว้ ผลลง notes\run-results.md
scripts\stack-down.bat    # ปิด stack
```

หน้าที่เปิดดูได้หลัง `real-run`: Jaeger http://localhost:16686, Prometheus http://localhost:9091, Grafana http://localhost:3001 (admin กับรหัสใน `.env` ซึ่ง git-ignore)

## ผลรันจริง

| รูป | ดูอะไร |
|---|---|
| `notes/screenshots/1-jaeger-trace.jpg` | trace เดียว 6 span ข้าม claims-api และ claims-worker (POST /claims, repo.Create, outbox publish, consume, repo.Get, repo.UpdateStatus) span outbox publish กินเวลา 1.03 วินาที (ยังไม่ได้ตรวจว่าเพราะอะไร เดาว่าเป็นการต่อ Kafka ครั้งแรกของ producer ไม่ใช่รอบ poll เพราะ relay poll ทุก 500 ms) |
| `notes/screenshots/2-prometheus-trace-export.jpg` | `trace_export_total`: api ok=6, worker ok=5, error=0 ทั้งคู่ |
| `notes/screenshots/3-grafana-overview.jpg` | dashboard overview แถว RED และ Business flow มีข้อมูล (Error ratio ว่างเพราะไม่มี 5xx) |
| `notes/screenshots/4-grafana-heap-panel.jpg` | panel Heap in use ที่ใช้ `go_memstats_heap_alloc_bytes` ของ api และ worker |
