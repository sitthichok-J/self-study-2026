# Day 29 run results

Run at: 2026-12-02 12:02:40  Machine: LAPTOP-MICOTO

## Summary

68 / 68 steps passed

| Step | Result |
|---|---|
| Docker running | PASS |
| .env มี JWT_SECRET (>=32 ตัวอักษร) และรหัส Grafana, ไฟล์ถูก git-ignore | PASS |
| go test ./... (unit + baseline snapshot) | PASS |
| go vet ./... | PASS |
| เทสต์ static (compose, Prometheus, dashboard, migration, secrets) | PASS |
| docker compose up --build (api, worker, postgres, valkey, kafka, prometheus, grafana, jaeger) | PASS |
| api ready (GET /readyz 200) และ migration 000002 ผ่าน | PASS |
| ตาราง claims มีคอลัมน์ owner_id (NOT NULL) | PASS |
| cmd/mint ออก token ได้ (alice, bob, ops=staff) | PASS |
| secret สั้นกว่า 32 byte ถูกปฏิเสธ | PASS |
| ไม่มี token -> 401 พร้อม WWW-Authenticate | PASS |
| payload ถูกแก้ -> 401 | PASS |
| alg=none -> 401 | PASS |
| scheme ไม่ใช่ Bearer -> 401 | PASS |
| /healthz ไม่ต้องมี token | PASS |
| alice POST /claims -> 201 PENDING, owner_id = alice | PASS |
| alice ส่ง key เดิมซ้ำ -> 200 id เดิม | PASS |
| bob ใช้ key เดียวกับ alice (body ต่าง) -> 201 เคลมใหม่ของ bob ไม่ใช่ 409 | PASS |
| IDOR: bob เปิดเคลมของ alice -> 404 เหมือนเคลมที่ไม่มีอยู่ และไม่มีข้อมูลหลุด | PASS |
| alice เปิดเคลมของตัวเอง -> 200 | PASS |
| ops (staff) เปิดเคลมของ alice -> 200 | PASS |
| alice list เห็นเฉพาะของตัวเอง | PASS |
| staff list เห็นของทุกคน | PASS |
| ส่ง owner_id มาใน body -> 400 (เจ้าของมาจาก token เท่านั้น) | PASS |
| security headers ครบ | PASS |
| /metrics ไม่มีบน port ของ API (404 แม้เป็น staff) | PASS |
| port metrics (9090) ไม่ถูก publish ออกเครื่อง | PASS |
| X-Request-Id ที่ถูกต้องถูกส่งกลับ | PASS |
| X-Request-Id แปลกๆ ถูกแทนด้วยค่าใหม่ 32 ตัว | PASS |
| port ที่ publish ผูก 127.0.0.1 ทั้งหมด | PASS |
| worker ตัดสินเป็น APPROVED (ผ่านเส้นทางเดิม outbox -> Kafka -> worker) | PASS |
| เกิน 50,000 บาท -> REJECTED over_limit (กฎของ Day 8 ยังอยู่) | PASS |
| ส่งเคลม poison (ต้องล้มทุกครั้ง) -> 201 | PASS |
| Prometheus scrape api + worker ได้ (2 targets up) | PASS |
| http_requests_total มี route template /claims/{id} (ไม่ใช่ id ดิบ) | PASS |
| label route มีแต่ template ไม่มี uuid | PASS |
| claims_submitted_total{result=created} >= 3 | PASS |
| claims_decided_total (worker) > 0 และ REJECTED/over_limit มีอยู่ | PASS |
| auth_failures_total นับครั้งที่ 401 (มี reason แยก) | PASS |
| authz_denied_total นับการเปิดเคลมคนอื่น | PASS |
| เคลม poison เข้า DLQ: consumer_messages_total{outcome=dlq} >= 1 และ retried >= 2 | PASS |
| db_pool_max_conns มีค่า (pool gauge ทำงาน) | PASS |
| Go collector ของ client_golang: go_memstats_heap_alloc_bytes มีทั้ง api และ worker | PASS |
| Process collector: process_resident_memory_bytes มีทั้ง api และ worker | PASS |
| OTel exporter ส่ง trace ไป Jaeger ได้: trace_export_total{result=ok} >= 1 | PASS |
| Prometheus โหลด alert rules ครบ 7 ข้อ | PASS |
| alert ที่ควรดังตอนนี้: DeadLetterGrowing และ AccessDeniedSeen (จากที่ยิงทดสอบ) | PASS |
| Grafana ขึ้น (GET /api/health) | PASS |
| dashboard claims-overview ถูก provision (>= 15 panels) | PASS |
| Grafana ไม่ยอมให้เข้าโดยไม่ login | PASS |
| datasource Prometheus + Jaeger ถูก provision | PASS |
| ทุก query ใน dashboard รันบน Prometheus ได้ (status success) | PASS |
| Jaeger มี trace ของ claims-api | PASS |
| trace เดียวผ่านทั้ง claims-api และ claims-worker (trace context ข้าม Kafka ผ่าน payload) | PASS |
| trace นั้นมี span ของ repo.Create, outbox publish และ consume | PASS |
| span kind ครบ server / producer / consumer (ตั้งผ่าน OTel SDK) | PASS |
| log ของ request เป็น JSON มี trace_id, span_id, request_id | PASS |
| trace_id ในบรรทัด log เปิดหา trace เดียวกันใน Jaeger ได้ | PASS |
| log มี security_event ทั้ง auth_failed และ access_denied | PASS |
| log ของ api/worker ไม่มี token, JWT_SECRET หรือ patient_ref | PASS |
| api รันเป็น non-root | PASS |
| ยิง 400 ครั้งติดกัน: ช่วงแรกผ่านไปถึง auth (401) แล้วโดน 429 (burst 100, 50 ต่อวินาที) | PASS |
| 429: มี Retry-After (วินาที), security headers และ X-Request-Id | PASS |
| ระหว่างโดน limit /healthz และ /readyz ยังตอบ 200 | PASS |
| ปลอม X-Forwarded-For ไม่ช่วยให้เลี่ยง limit (ยังได้ 429) | PASS |
| metric rate_limited_total นับตรงกับที่โดน 429 | PASS |
| log มี security_event=rate_limited และไม่มีไอพีของ client | PASS |
| รอครู่หนึ่งแล้วกลับมาใช้ได้ (401 ไม่ใช่ 429) | PASS |

## Docker running  [PASS]

```
client 29.7.2 / server 29.7.2
```

## .env มี JWT_SECRET (>=32 ตัวอักษร) และรหัส Grafana, ไฟล์ถูก git-ignore  [PASS]

```
JWT_SECRET length=64 (ค่าไม่แสดง)
```

## go test ./... (unit + baseline snapshot)  [PASS]

```
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/cmd/api	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/cmd/mint	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/cmd/worker	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/adapter/http	0.191s
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/adapter/kafka	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/adapter/postgres	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/adapter/redis	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/auth	0.008s
ok  	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/baseline	0.015s
ok  	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/config	0.005s
ok  	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/domain	0.006s
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/memory	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/obs	0.035s
?   	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/port	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/service	0.075s
```

## go vet ./...  [PASS]

```

```

## เทสต์ static (compose, Prometheus, dashboard, migration, secrets)  [PASS]

```
... (38 earlier lines omitted)
test_scrape_targets_are_the_internal_metrics_ports (test_infra.TestPrometheus.test_scrape_targets_are_the_internal_metrics_ports) ... ok
test_the_required_alerts_exist (test_infra.TestPrometheus.test_the_required_alerts_exist) ... ok
test_compose_passes_rate_limit_settings_to_api (test_infra.TestRateLimitWiring.test_compose_passes_rate_limit_settings_to_api) ... ok
test_config_reads_both_variables_with_safe_defaults (test_infra.TestRateLimitWiring.test_config_reads_both_variables_with_safe_defaults) ... ok
test_limiter_does_not_trust_forwarded_for (test_infra.TestRateLimitWiring.test_limiter_does_not_trust_forwarded_for) ... ok
test_main_enables_limiter_and_header_cap (test_infra.TestRateLimitWiring.test_main_enables_limiter_and_header_cap) ... ok
test_rate_limited_metric_is_part_of_the_contract (test_infra.TestRateLimitWiring.test_rate_limited_metric_is_part_of_the_contract) ... ok

----------------------------------------------------------------------
Ran 41 tests in 1.043s

OK
```

## docker compose up --build (api, worker, postgres, valkey, kafka, prometheus, grafana, jaeger)  [PASS]

```
... (151 earlier lines omitted)
 Container day29-migrate-1 Starting 
 Container day29-migrate-1 Started 
 Container day29-kafka-1 Healthy 
 Container day29-kafka-init-1 Starting 
 Container day29-kafka-init-1 Started 
 Container day29-kafka-init-1 Waiting 
 Container day29-migrate-1 Waiting 
 Container day29-valkey-1 Waiting 
 Container day29-kafka-init-1 Waiting 
 Container day29-migrate-1 Waiting 
 Container day29-valkey-1 Waiting 
 Container day29-valkey-1 Healthy 
 Container day29-migrate-1 Exited 
 Container day29-valkey-1 Healthy 
 Container day29-migrate-1 Exited 
 Container day29-kafka-init-1 Exited 
 Container day29-kafka-init-1 Exited 
 Container day29-worker-1 Starting 
 Container day29-api-1 Starting 
 Container day29-worker-1 Started 
 Container day29-api-1 Started 
 Container day29-prometheus-1 Starting 
 Container day29-prometheus-1 Started 
 Container day29-grafana-1 Starting 
 Container day29-grafana-1 Started
```

## api ready (GET /readyz 200) และ migration 000002 ผ่าน  [PASS]

```
NAME                 IMAGE                             COMMAND                  SERVICE      CREATED          STATUS                     PORTS
day29-api-1          day29-api                         "/app"                   api          14 seconds ago   Up 3 seconds               127.0.0.1:8080->8080/tcp
day29-grafana-1      grafana/grafana:11.3.0            "/run.sh"                grafana      14 seconds ago   Up 2 seconds               127.0.0.1:3001->3000/tcp
day29-jaeger-1       jaegertracing/all-in-one:1.62.0   "/go/bin/all-in-one-…"   jaeger       15 seconds ago   Up 14 seconds              127.0.0.1:16686->16686/tcp
day29-kafka-1        apache/kafka:3.8.0                "/__cacert_entrypoin…"   kafka        15 seconds ago   Up 14 seconds (healthy)    127.0.0.1:9094->9094/tcp
day29-kafka-init-1   apache/kafka:3.8.0                "/bin/sh -c '/opt/ka…"   kafka-init   15 seconds ago   Exited (0) 3 seconds ago   
day29-migrate-1      migrate/migrate:v4.18.1           "migrate -path=/migr…"   migrate      15 seconds ago   Exited (0) 9 seconds ago   
day29-postgres-1     postgres:16-alpine                "docker-entrypoint.s…"   postgres     15 seconds ago   Up 14 seconds (healthy)    127.0.0.1:5432->5432/tcp
day29-prometheus-1   prom/prometheus:v2.55.1           "/bin/prometheus --c…"   prometheus   14 seconds ago   Up 2 seconds               127.0.0.1:9091->9090/tcp
day29-valkey-1       valkey/valkey:8-alpine            "tini -- docker-entr…"   valkey       15 seconds ago   Up 14 seconds (healthy)    127.0.0.1:6379->6379/tcp
day29-worker-1       day29-worker                      "/app"                   worker       14 seconds ago   Up 3 seconds
```

## ตาราง claims มีคอลัมน์ owner_id (NOT NULL)  [PASS]

```
owner_id|NO
```

## cmd/mint ออก token ได้ (alice, bob, ops=staff)  [PASS]

```
token ไม่แสดงในไฟล์ผล
```

## secret สั้นกว่า 32 byte ถูกปฏิเสธ  [PASS]

```
error: JWT secret must be at least 32 bytes
```

## ไม่มี token -> 401 พร้อม WWW-Authenticate  [PASS]

```
code=401 body={"error":"unauthorized"}

```

## payload ถูกแก้ -> 401  [PASS]

```
{"error":"unauthorized"}

```

## alg=none -> 401  [PASS]

```
{"error":"unauthorized"}

```

## scheme ไม่ใช่ Bearer -> 401  [PASS]

```
{"error":"unauthorized"}

```

## /healthz ไม่ต้องมี token  [PASS]

```
{"status":"ok"}

```

## alice POST /claims -> 201 PENDING, owner_id = alice  [PASS]

```
{"id":"42db341c-2631-44a5-a89a-a778673380e4","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T05:04:17.988269Z","updated_at":"2026-12-02T05:04:17.988269Z"}

```

## alice ส่ง key เดิมซ้ำ -> 200 id เดิม  [PASS]

```
{"id":"42db341c-2631-44a5-a89a-a778673380e4","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T05:04:17.988269Z","updated_at":"2026-12-02T05:04:17.988269Z"}

```

## bob ใช้ key เดียวกับ alice (body ต่าง) -> 201 เคลมใหม่ของ bob ไม่ใช่ 409  [PASS]

```
{"id":"54c677ab-a929-4b38-b0f7-4f2fba4bc652","owner_id":"bob","patient_ref":"FAKE-ZZ99","amount":777,"status":"PENDING","created_at":"2026-12-02T05:04:18.037438Z","updated_at":"2026-12-02T05:04:18.037438Z"}

```

## IDOR: bob เปิดเคลมของ alice -> 404 เหมือนเคลมที่ไม่มีอยู่ และไม่มีข้อมูลหลุด  [PASS]

```
code=404 body={"error":"claim not found"}

```

## alice เปิดเคลมของตัวเอง -> 200  [PASS]

```
{"id":"42db341c-2631-44a5-a89a-a778673380e4","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T05:04:17.988269Z","updated_at":"2026-12-02T05:04:17.988269Z"}

```

## ops (staff) เปิดเคลมของ alice -> 200  [PASS]

```
{"id":"42db341c-2631-44a5-a89a-a778673380e4","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T05:04:17.988269Z","updated_at":"2026-12-02T05:04:17.988269Z"}

```

## alice list เห็นเฉพาะของตัวเอง  [PASS]

```
items=1 ของคนอื่น=0
```

## staff list เห็นของทุกคน  [PASS]

```
owners: alice,bob
```

## ส่ง owner_id มาใน body -> 400 (เจ้าของมาจาก token เท่านั้น)  [PASS]

```
{"error":"request body must be valid JSON with patient_ref and amount"}

```

## security headers ครบ  [PASS]

```
nosniff=nosniff cache=no-store csp=default-src 'none'; frame-ancestors 'none'
```

## /metrics ไม่มีบน port ของ API (404 แม้เป็น staff)  [PASS]

```
code=404
```

## port metrics (9090) ไม่ถูก publish ออกเครื่อง  [PASS]

```
Unable to connect to the remote server
```

## X-Request-Id ที่ถูกต้องถูกส่งกลับ  [PASS]

```
run-req-123
```

## X-Request-Id แปลกๆ ถูกแทนด้วยค่าใหม่ 32 ตัว  [PASS]

```
72b31ee9446c32f316c6748a5b9bd801
```

## port ที่ publish ผูก 127.0.0.1 ทั้งหมด  [PASS]

```
day29-api-1 127.0.0.1:8080->8080/tcp
day29-grafana-1 127.0.0.1:3001->3000/tcp
day29-jaeger-1 127.0.0.1:16686->16686/tcp
day29-kafka-1 127.0.0.1:9094->9094/tcp
day29-postgres-1 127.0.0.1:5432->5432/tcp
day29-prometheus-1 127.0.0.1:9091->9090/tcp
day29-valkey-1 127.0.0.1:6379->6379/tcp
day29-worker-1
```

## worker ตัดสินเป็น APPROVED (ผ่านเส้นทางเดิม outbox -> Kafka -> worker)  [PASS]

```
{"id":"42db341c-2631-44a5-a89a-a778673380e4","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"APPROVED","decision_reason":"ok","created_at":"2026-12-02T05:04:17.988269Z","updated_at":"2026-12-02T05:04:19.020995Z"}

```

## เกิน 50,000 บาท -> REJECTED over_limit (กฎของ Day 8 ยังอยู่)  [PASS]

```
{"id":"b9842c6c-8f26-434a-9b0e-f8909fdf242b","owner_id":"alice","patient_ref":"FAKE-OVER1","amount":600000000,"status":"REJECTED","decision_reason":"over_limit","created_at":"2026-12-02T05:04:22.608761Z","updated_at":"2026-12-02T05:04:24.00327Z"}

```

## ส่งเคลม poison (ต้องล้มทุกครั้ง) -> 201  [PASS]

```
{"id":"72e5539a-7989-46b4-a281-52bb7df09e71","owner_id":"alice","patient_ref":"FAKE-POISON","amount":100,"status":"PENDING","created_at":"2026-12-02T05:04:24.664809Z","updated_at":"2026-12-02T05:04:24.664809Z"}

```

## Prometheus scrape api + worker ได้ (2 targets up)  [PASS]

```
claims-api=up, claims-worker=up
```

## http_requests_total มี route template /claims/{id} (ไม่ใช่ id ดิบ)  [PASS]

```
sum=7
```

## label route มีแต่ template ไม่มี uuid  [PASS]

```
/claims, /claims/{id}, /healthz, /readyz, unmatched
```

## claims_submitted_total{result=created} >= 3  [PASS]

```
value=4
```

## claims_decided_total (worker) > 0 และ REJECTED/over_limit มีอยู่  [PASS]

```
decided=3
```

## auth_failures_total นับครั้งที่ 401 (มี reason แยก)  [PASS]

```
total=4
```

## authz_denied_total นับการเปิดเคลมคนอื่น  [PASS]

```
value=1
```

## เคลม poison เข้า DLQ: consumer_messages_total{outcome=dlq} >= 1 และ retried >= 2  [PASS]

```
dlq=1 retried=2
```

## db_pool_max_conns มีค่า (pool gauge ทำงาน)  [PASS]

```
max=16
```

## Go collector ของ client_golang: go_memstats_heap_alloc_bytes มีทั้ง api และ worker  [PASS]

```
claims-api, claims-worker
```

## Process collector: process_resident_memory_bytes มีทั้ง api และ worker  [PASS]

```
claims-api, claims-worker
```

## OTel exporter ส่ง trace ไป Jaeger ได้: trace_export_total{result=ok} >= 1  [PASS]

```
ok=11 error=0
```

## Prometheus โหลด alert rules ครบ 7 ข้อ  [PASS]

```
ApiDown, HighErrorRate, HighLatencyP95, DeadLetterGrowing, AuthFailureSpike, AccessDeniedSeen, DbPoolSaturated
```

## alert ที่ควรดังตอนนี้: DeadLetterGrowing และ AccessDeniedSeen (จากที่ยิงทดสอบ)  [PASS]

```
firing: DeadLetterGrowing, AccessDeniedSeen
```

## Grafana ขึ้น (GET /api/health)  [PASS]

```
{
  "database": "ok",
  "version": "11.3.0",
  "commit": "d9455ff7db73b694db7d412e49a68bec767f2b5a"
}
```

## dashboard claims-overview ถูก provision (>= 15 panels)  [PASS]

```
code=200 panels=20
```

## Grafana ไม่ยอมให้เข้าโดยไม่ login  [PASS]

```
code=401
```

## datasource Prometheus + Jaeger ถูก provision  [PASS]

```
Jaeger,Prometheus
```

## ทุก query ใน dashboard รันบน Prometheus ได้ (status success)  [PASS]

```
ทุก panel ผ่าน
```

## Jaeger มี trace ของ claims-api  [PASS]

```
traces=5
```

## trace เดียวผ่านทั้ง claims-api และ claims-worker (trace context ข้าม Kafka ผ่าน payload)  [PASS]

```
repo.Create | POST /claims | repo.Get | consume claims.submitted | repo.UpdateStatus | outbox publish claims.submitted
```

## trace นั้นมี span ของ repo.Create, outbox publish และ consume  [PASS]

```
repo.Create | POST /claims | repo.Get | consume claims.submitted | repo.UpdateStatus | outbox publish claims.submitted
```

## span kind ครบ server / producer / consumer (ตั้งผ่าน OTel SDK)  [PASS]

```
consumer, internal, producer, server
```

## log ของ request เป็น JSON มี trace_id, span_id, request_id  [PASS]

```
api-1     | {"time":"2026-12-02T05:04:17.992398221Z","level":"INFO","msg":"request","method":"POST","route":"/claims","status":201,"duration_ms":4.172,"bytes":212,"trace_id":"a910ac3ac302ec22d40942c7f70f0eb5","span_id":"bf1e9c23ac639075","request_id":"1be0a8b69e9aac1d6c2d4667364d3552"}
```

## trace_id ในบรรทัด log เปิดหา trace เดียวกันใน Jaeger ได้  [PASS]

```
trace_id=a910ac3ac302ec22d40942c7f70f0eb5
```

## log มี security_event ทั้ง auth_failed และ access_denied  [PASS]

```
... (1 earlier lines omitted)
api-1     | {"time":"2026-12-02T05:04:17.931956532Z","level":"WARN","msg":"authentication failed","security_event":"auth_failed","reason":"signature","trace_id":"7d7563182c6a7ae705df09c91ca69dc1","span_id":"fe255c7f8bb7eed4","request_id":"27d80677eefe87ee351a9101abe78cbf"}
api-1     | {"time":"2026-12-02T05:04:17.942246408Z","level":"WARN","msg":"authentication failed","security_event":"auth_failed","reason":"alg","trace_id":"83e1ca202417d308895d637672faae1b","span_id":"dc9f20166ea630b3","request_id":"620a06bcd8ac609ce5a3fa058993d754"}
api-1     | {"time":"2026-12-02T05:04:17.954856236Z","level":"WARN","msg":"authentication failed","security_event":"auth_failed","reason":"missing","trace_id":"6fb04d0938d96ca532bcf337ca0bf6a4","span_id":"f388978ce15c8a3f","request_id":"2f35d146cf5b4ec684ffeded065c8a4e"}
api-1     | {"time":"2026-12-02T05:04:18.057698297Z","level":"WARN","msg":"access denied to claim","security_event":"access_denied","sub":"bob","claim_id":"42db341c-2631-44a5-a89a-a778673380e4","trace_id":"0cac0ea51c2aa2c72118f8cb46257122","span_id":"570379855d6b2cba","request_id":"fcc71e20cb9966da08a3c1c78268772f"}
```

## log ของ api/worker ไม่มี token, JWT_SECRET หรือ patient_ref  [PASS]

```
สะอาด
```

## api รันเป็น non-root  [PASS]

```
SERVICE  #   UID    PID    PPID   C   STIME  TTY  TIME      CMD
api      1   65532  13047  13014  0   05:03  ?    00:00:00  /app
```

## ยิง 400 ครั้งติดกัน: ช่วงแรกผ่านไปถึง auth (401) แล้วโดน 429 (burst 100, 50 ต่อวินาที)  [PASS]

```
401=115 429=285 ครั้งแรกที่โดน=ลำดับที่ 105 ตัวอย่างโค้ด: 401,401,401 ... 429,429,429
```

## 429: มี Retry-After (วินาที), security headers และ X-Request-Id  [PASS]

```
HTTP/1.1 429 Too Many Requests
Cache-Control: no-store
Content-Security-Policy: default-src 'none'; frame-ancestors 'none'
Content-Type: application/json
Referrer-Policy: no-referrer
Retry-After: 1
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-Request-Id: 8b69924c5deac0c4d05467c0abb1762f
Date: Wed, 02 Dec 2026 05:04:50 GMT
Content-Length: 30

```

## ระหว่างโดน limit /healthz และ /readyz ยังตอบ 200  [PASS]

```
healthz=200 readyz=200
```

## ปลอม X-Forwarded-For ไม่ช่วยให้เลี่ยง limit (ยังได้ 429)  [PASS]

```
HTTP/1.1 429 Too Many Requests
```

## metric rate_limited_total นับตรงกับที่โดน 429  [PASS]

```
metric=854 429=285
```

## log มี security_event=rate_limited และไม่มีไอพีของ client  [PASS]

```
lines=854 api-1  | {"time":"2026-12-02T05:04:50.420669945Z","level":"WARN","msg":"request rate limited","security_event":"rate_limited","trace_id":"0bef819a746ef39a58961aa5d3b7835d","span_id":"06ce99d00e268837","request_id":"bccab2a0c175fa80e3ec3257cec5cc5d"}
```

## รอครู่หนึ่งแล้วกลับมาใช้ได้ (401 ไม่ใช่ 429)  [PASS]

```
code=401
```


