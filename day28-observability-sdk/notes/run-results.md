# Day 28 run results

Run at: 2026-12-02 09:00:59  Machine: LAPTOP-MICOTO

## Summary

61 / 61 steps passed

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
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/cmd/api	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/cmd/mint	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/cmd/worker	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/adapter/http	0.035s
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/adapter/kafka	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/adapter/postgres	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/adapter/redis	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/auth	(cached)
ok  	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/baseline	0.018s
ok  	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/config	(cached)
ok  	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/domain	(cached)
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/memory	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/obs	0.042s
?   	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/port	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day28-observability-sdk/internal/service	0.078s
```

## go vet ./...  [PASS]

```

```

## เทสต์ static (compose, Prometheus, dashboard, migration, secrets)  [PASS]

```
... (30 earlier lines omitted)
test_no_hardcoded_secret_assignments_outside_tests (test_infra.TestNoSecretsInRepo.test_no_hardcoded_secret_assignments_outside_tests) ... ok
test_no_private_keys_cloud_keys_or_real_looking_tokens (test_infra.TestNoSecretsInRepo.test_no_private_keys_cloud_keys_or_real_looking_tokens) ... ok
test_alert_metrics_and_labels_exist_in_go (test_infra.TestPrometheus.test_alert_metrics_and_labels_exist_in_go) ... ok
test_alert_rules_are_well_formed (test_infra.TestPrometheus.test_alert_rules_are_well_formed) ... ok
test_rules_file_is_mounted_where_prometheus_expects_it (test_infra.TestPrometheus.test_rules_file_is_mounted_where_prometheus_expects_it) ... ok
test_scrape_targets_are_the_internal_metrics_ports (test_infra.TestPrometheus.test_scrape_targets_are_the_internal_metrics_ports) ... ok
test_the_required_alerts_exist (test_infra.TestPrometheus.test_the_required_alerts_exist) ... ok

----------------------------------------------------------------------
Ran 33 tests in 1.044s

OK
```

## docker compose up --build (api, worker, postgres, valkey, kafka, prometheus, grafana, jaeger)  [PASS]

```
... (142 earlier lines omitted)
 Container day28-migrate-1 Starting 
 Container day28-migrate-1 Started 
 Container day28-kafka-1 Healthy 
 Container day28-kafka-init-1 Starting 
 Container day28-kafka-init-1 Started 
 Container day28-valkey-1 Waiting 
 Container day28-valkey-1 Waiting 
 Container day28-migrate-1 Waiting 
 Container day28-migrate-1 Waiting 
 Container day28-kafka-init-1 Waiting 
 Container day28-kafka-init-1 Waiting 
 Container day28-migrate-1 Exited 
 Container day28-valkey-1 Healthy 
 Container day28-migrate-1 Exited 
 Container day28-valkey-1 Healthy 
 Container day28-kafka-init-1 Exited 
 Container day28-api-1 Starting 
 Container day28-kafka-init-1 Exited 
 Container day28-worker-1 Starting 
 Container day28-worker-1 Started 
 Container day28-api-1 Started 
 Container day28-prometheus-1 Starting 
 Container day28-prometheus-1 Started 
 Container day28-grafana-1 Starting 
 Container day28-grafana-1 Started
```

## api ready (GET /readyz 200) และ migration 000002 ผ่าน  [PASS]

```
NAME                 IMAGE                             COMMAND                  SERVICE      CREATED          STATUS                      PORTS
day28-api-1          day28-api                         "/app"                   api          15 seconds ago   Up 3 seconds                127.0.0.1:8080->8080/tcp
day28-grafana-1      grafana/grafana:11.3.0            "/run.sh"                grafana      15 seconds ago   Up 2 seconds                127.0.0.1:3001->3000/tcp
day28-jaeger-1       jaegertracing/all-in-one:1.62.0   "/go/bin/all-in-one-…"   jaeger       15 seconds ago   Up 14 seconds               127.0.0.1:16686->16686/tcp
day28-kafka-1        apache/kafka:3.8.0                "/__cacert_entrypoin…"   kafka        15 seconds ago   Up 14 seconds (healthy)     127.0.0.1:9094->9094/tcp
day28-kafka-init-1   apache/kafka:3.8.0                "/bin/sh -c '/opt/ka…"   kafka-init   15 seconds ago   Exited (0) 3 seconds ago    
day28-migrate-1      migrate/migrate:v4.18.1           "migrate -path=/migr…"   migrate      15 seconds ago   Exited (0) 10 seconds ago   
day28-postgres-1     postgres:16-alpine                "docker-entrypoint.s…"   postgres     15 seconds ago   Up 14 seconds (healthy)     127.0.0.1:5432->5432/tcp
day28-prometheus-1   prom/prometheus:v2.55.1           "/bin/prometheus --c…"   prometheus   15 seconds ago   Up 2 seconds                127.0.0.1:9091->9090/tcp
day28-valkey-1       valkey/valkey:8-alpine            "tini -- docker-entr…"   valkey       15 seconds ago   Up 14 seconds (healthy)     127.0.0.1:6379->6379/tcp
day28-worker-1       day28-worker                      "/app"                   worker       15 seconds ago   Up 3 seconds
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
{"id":"bccdd596-f9cb-4b5e-a85f-2edfeb9f2911","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T02:02:14.23656Z","updated_at":"2026-12-02T02:02:14.23656Z"}

```

## alice ส่ง key เดิมซ้ำ -> 200 id เดิม  [PASS]

```
{"id":"bccdd596-f9cb-4b5e-a85f-2edfeb9f2911","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T02:02:14.23656Z","updated_at":"2026-12-02T02:02:14.23656Z"}

```

## bob ใช้ key เดียวกับ alice (body ต่าง) -> 201 เคลมใหม่ของ bob ไม่ใช่ 409  [PASS]

```
{"id":"78dca7b3-3d8c-4145-b21b-7966156fcf07","owner_id":"bob","patient_ref":"FAKE-ZZ99","amount":777,"status":"PENDING","created_at":"2026-12-02T02:02:14.282133Z","updated_at":"2026-12-02T02:02:14.282133Z"}

```

## IDOR: bob เปิดเคลมของ alice -> 404 เหมือนเคลมที่ไม่มีอยู่ และไม่มีข้อมูลหลุด  [PASS]

```
code=404 body={"error":"claim not found"}

```

## alice เปิดเคลมของตัวเอง -> 200  [PASS]

```
{"id":"bccdd596-f9cb-4b5e-a85f-2edfeb9f2911","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T02:02:14.23656Z","updated_at":"2026-12-02T02:02:14.23656Z"}

```

## ops (staff) เปิดเคลมของ alice -> 200  [PASS]

```
{"id":"bccdd596-f9cb-4b5e-a85f-2edfeb9f2911","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-12-02T02:02:14.23656Z","updated_at":"2026-12-02T02:02:14.23656Z"}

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
e4243109b171bd5df969c55e90d43dc4
```

## port ที่ publish ผูก 127.0.0.1 ทั้งหมด  [PASS]

```
day28-api-1 127.0.0.1:8080->8080/tcp
day28-grafana-1 127.0.0.1:3001->3000/tcp
day28-jaeger-1 127.0.0.1:16686->16686/tcp
day28-kafka-1 127.0.0.1:9094->9094/tcp
day28-postgres-1 127.0.0.1:5432->5432/tcp
day28-prometheus-1 127.0.0.1:9091->9090/tcp
day28-valkey-1 127.0.0.1:6379->6379/tcp
day28-worker-1
```

## worker ตัดสินเป็น APPROVED (ผ่านเส้นทางเดิม outbox -> Kafka -> worker)  [PASS]

```
{"id":"bccdd596-f9cb-4b5e-a85f-2edfeb9f2911","owner_id":"alice","patient_ref":"FAKE-AB12","amount":150000,"status":"APPROVED","decision_reason":"ok","created_at":"2026-12-02T02:02:14.23656Z","updated_at":"2026-12-02T02:02:15.666962Z"}

```

## เกิน 50,000 บาท -> REJECTED over_limit (กฎของ Day 8 ยังอยู่)  [PASS]

```
{"id":"791d3d29-ac8d-4bbc-bfc5-438cf7afa495","owner_id":"alice","patient_ref":"FAKE-OVER1","amount":600000000,"status":"REJECTED","decision_reason":"over_limit","created_at":"2026-12-02T02:02:18.842474Z","updated_at":"2026-12-02T02:02:20.127353Z"}

```

## ส่งเคลม poison (ต้องล้มทุกครั้ง) -> 201  [PASS]

```
{"id":"d036892e-0eea-4c0e-b83d-75c6fb68e9e2","owner_id":"alice","patient_ref":"FAKE-POISON","amount":100,"status":"PENDING","created_at":"2026-12-02T02:02:20.893307Z","updated_at":"2026-12-02T02:02:20.893307Z"}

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
traces=22
```

## trace เดียวผ่านทั้ง claims-api และ claims-worker (trace context ข้าม Kafka ผ่าน payload)  [PASS]

```
repo.Create | repo.Get | consume claims.submitted | repo.UpdateStatus | outbox publish claims.submitted | POST /claims
```

## trace นั้นมี span ของ repo.Create, outbox publish และ consume  [PASS]

```
repo.Create | repo.Get | consume claims.submitted | repo.UpdateStatus | outbox publish claims.submitted | POST /claims
```

## span kind ครบ server / producer / consumer (ตั้งผ่าน OTel SDK)  [PASS]

```
consumer, internal, producer, server
```

## log ของ request เป็น JSON มี trace_id, span_id, request_id  [PASS]

```
api-1     | {"time":"2026-12-02T02:02:14.241740115Z","level":"INFO","msg":"request","method":"POST","route":"/claims","status":201,"duration_ms":5.339,"bytes":210,"trace_id":"db9a252f4758e5944d73befb858482d4","span_id":"dba1431105c5fed5","request_id":"0b0e08501050c991c55f89dffef6f378"}
```

## trace_id ในบรรทัด log เปิดหา trace เดียวกันใน Jaeger ได้  [PASS]

```
trace_id=db9a252f4758e5944d73befb858482d4
```

## log มี security_event ทั้ง auth_failed และ access_denied  [PASS]

```
... (1 earlier lines omitted)
api-1     | {"time":"2026-12-02T02:02:14.164692311Z","level":"WARN","msg":"authentication failed","security_event":"auth_failed","reason":"signature","trace_id":"f932edb472e2c7ce729c54d4deed4cb7","span_id":"cbe63fa38c1f33c5","request_id":"2ec44cb4543169825a1ff431e1ea55ac"}
api-1     | {"time":"2026-12-02T02:02:14.179407057Z","level":"WARN","msg":"authentication failed","security_event":"auth_failed","reason":"alg","trace_id":"65ca64a21af372ee5520051b785ed956","span_id":"dae298feb6c18f61","request_id":"5fa0ef4048c5232f460e3d6d3854ca9b"}
api-1     | {"time":"2026-12-02T02:02:14.195813596Z","level":"WARN","msg":"authentication failed","security_event":"auth_failed","reason":"missing","trace_id":"bc2a6df554399e40a24d6de9e012e085","span_id":"4afbdb684b82b4e8","request_id":"0641ddbed30aa2372e406836aaee3890"}
api-1     | {"time":"2026-12-02T02:02:14.303142194Z","level":"WARN","msg":"access denied to claim","security_event":"access_denied","sub":"bob","claim_id":"bccdd596-f9cb-4b5e-a85f-2edfeb9f2911","trace_id":"3ef3e21261062455f2e262c64b5cafec","span_id":"6d5160a88ac2a6fb","request_id":"f743df98d7c661dd9491a9fca1d8d830"}
```

## log ของ api/worker ไม่มี token, JWT_SECRET หรือ patient_ref  [PASS]

```
สะอาด
```

## api รันเป็น non-root  [PASS]

```
SERVICE  #   UID    PID    PPID   C   STIME  TTY  TIME      CMD
api      1   65532  87238  87206  0   02:01  ?    00:00:00  /app
```


