# Day 8 run results

Run at: 2026-11-30 08:55:10  Machine: LAPTOP-MICOTO

## Summary

| Step | Result |
|---|---|
| Docker running | PASS |
| go mod tidy (creates go.sum) | PASS |
| gofmt clean (no files listed) | FAIL |
| go vet ./... (compiles every package incl. adapters) | PASS |
| go test ./... -race | PASS |
| docker compose up --build | PASS |
| api ready (/readyz 200) | PASS |
| migration created claims + outbox | PASS |
| topics exist | PASS |
| POST /claims -> 201 PENDING | PASS |
| same Idempotency-Key + same body -> 200, same id | PASS |
| same key + different body -> 409 | PASS |
| no Idempotency-Key -> 400 | PASS |
| real-looking patient_ref refused -> 400 | PASS |
| worker approves claim (async) | PASS |
| worker rejects over-limit claim | PASS |
| GET /claims?status=APPROVED lists it | PASS |
| GET by id is cached in Valkey | PASS |
| outbox drained (0 unsent) | PASS |
| poison claim: retried then parked in DLQ, stays PENDING | PASS |
| Kafka down: API still accepts (201), event waits in outbox | PASS |
| Kafka back: relay sends, claim gets APPROVED, nothing lost | PASS |
| worker and api exit 0 on SIGTERM | PASS |
| worker log sample (info only, for the record) | PASS |

## Docker running  [PASS]

```
client 29.7.2 / server 29.7.2
```

## go mod tidy (creates go.sum)  [PASS]

```

```

## gofmt clean (no files listed)  [FAIL]

```
listed: cmd/api/main.go
cmd/worker/main.go
internal/adapter/http/handler.go
internal/adapter/http/handler_test.go
internal/adapter/kafka/kafka.go
internal/adapter/postgres/repo.go
internal/adapter/redis/cache.go
internal/baseline/baseline_test.go
internal/config/config.go
internal/config/config_test.go
internal/domain/claim.go
internal/domain/claim_test.go
internal/memory/memory.go
internal/port/port.go
internal/service/claims.go
internal/service/consumer.go
internal/service/relay.go
internal/service/service_test.go
```

## go vet ./... (compiles every package incl. adapters)  [PASS]

```

```

## go test ./... -race  [PASS]

```
?   	github.com/sitthichok-J/self-study-2026/day08-backend/cmd/api	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day08-backend/cmd/worker	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day08-backend/internal/adapter/http	1.138s
?   	github.com/sitthichok-J/self-study-2026/day08-backend/internal/adapter/kafka	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day08-backend/internal/adapter/postgres	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day08-backend/internal/adapter/redis	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day08-backend/internal/baseline	1.044s
ok  	github.com/sitthichok-J/self-study-2026/day08-backend/internal/config	1.023s
ok  	github.com/sitthichok-J/self-study-2026/day08-backend/internal/domain	1.026s
?   	github.com/sitthichok-J/self-study-2026/day08-backend/internal/memory	[no test files]
?   	github.com/sitthichok-J/self-study-2026/day08-backend/internal/port	[no test files]
ok  	github.com/sitthichok-J/self-study-2026/day08-backend/internal/service	1.035s
```

## docker compose up --build  [PASS]

```
... (132 earlier lines omitted)
 Container day08-valkey-1 Started 
 Container day08-postgres-1 Started 
 Container day08-postgres-1 Waiting 
 Container day08-postgres-1 Healthy 
 Container day08-migrate-1 Starting 
 Container day08-migrate-1 Started 
 Container day08-kafka-1 Healthy 
 Container day08-kafka-init-1 Starting 
 Container day08-kafka-init-1 Started 
 Container day08-valkey-1 Waiting 
 Container day08-migrate-1 Waiting 
 Container day08-migrate-1 Waiting 
 Container day08-kafka-init-1 Waiting 
 Container day08-valkey-1 Waiting 
 Container day08-kafka-init-1 Waiting 
 Container day08-valkey-1 Healthy 
 Container day08-migrate-1 Exited 
 Container day08-migrate-1 Exited 
 Container day08-valkey-1 Healthy 
 Container day08-kafka-init-1 Exited 
 Container day08-kafka-init-1 Exited 
 Container day08-api-1 Starting 
 Container day08-worker-1 Starting 
 Container day08-worker-1 Started 
 Container day08-api-1 Started
```

## api ready (/readyz 200)  [PASS]

```
NAME                 IMAGE                     COMMAND                  SERVICE      CREATED          STATUS                     PORTS
day08-api-1          day08-api                 "/app"                   api          11 seconds ago   Up Less than a second      0.0.0.0:8080->8080/tcp, [::]:8080->8080/tcp
day08-kafka-1        apache/kafka:3.8.0        "/__cacert_entrypoin…"   kafka        11 seconds ago   Up 11 seconds (healthy)    0.0.0.0:9094->9094/tcp, [::]:9094->9094/tcp
day08-kafka-init-1   apache/kafka:3.8.0        "/bin/sh -c '/opt/ka…"   kafka-init   11 seconds ago   Exited (0) 1 second ago    
day08-migrate-1      migrate/migrate:v4.18.1   "migrate -path=/migr…"   migrate      11 seconds ago   Exited (0) 6 seconds ago   
day08-postgres-1     postgres:16-alpine        "docker-entrypoint.s…"   postgres     11 seconds ago   Up 11 seconds (healthy)    0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp
day08-valkey-1       valkey/valkey:8-alpine    "tini -- docker-entr…"   valkey       11 seconds ago   Up 11 seconds (healthy)    0.0.0.0:6379->6379/tcp, [::]:6379->6379/tcp
day08-worker-1       day08-worker              "/app"                   worker       11 seconds ago   Up Less than a second
```

## migration created claims + outbox  [PASS]

```
2
```

## topics exist  [PASS]

```
__consumer_offsets
claims.submitted
claims.submitted.dlq
```

## POST /claims -> 201 PENDING  [PASS]

```
{"id":"b2dfa234-8fe8-4f97-9311-1dd506f1e6f7","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-11-30T01:56:24.740355Z","updated_at":"2026-11-30T01:56:24.740355Z"}

```

## same Idempotency-Key + same body -> 200, same id  [PASS]

```
{"id":"b2dfa234-8fe8-4f97-9311-1dd506f1e6f7","patient_ref":"FAKE-AB12","amount":150000,"status":"PENDING","created_at":"2026-11-30T01:56:24.740355Z","updated_at":"2026-11-30T01:56:24.740355Z"}

```

## same key + different body -> 409  [PASS]

```

```

## no Idempotency-Key -> 400  [PASS]

```

```

## real-looking patient_ref refused -> 400  [PASS]

```

```

## worker approves claim (async)  [PASS]

```
{"id":"b2dfa234-8fe8-4f97-9311-1dd506f1e6f7","patient_ref":"FAKE-AB12","amount":150000,"status":"APPROVED","decision_reason":"ok","created_at":"2026-11-30T01:56:24.740355Z","updated_at":"2026-11-30T01:56:27.287808Z"}

```

## worker rejects over-limit claim  [PASS]

```
{"id":"f8752784-77b6-4fa6-9fa9-f8e8bb69f5f6","patient_ref":"FAKE-BIG1","amount":9000000,"status":"REJECTED","decision_reason":"over_limit","created_at":"2026-11-30T01:56:28.952397Z","updated_at":"2026-11-30T01:56:30.312348Z"}

```

## GET /claims?status=APPROVED lists it  [PASS]

```
{"items":[{"id":"b2dfa234-8fe8-4f97-9311-1dd506f1e6f7","patient_ref":"FAKE-AB12","amount":150000,"status":"APPROVED","decision_reason":"ok","created_at":"2026-11-30T01:56:24.740355Z","updated_at":"2026-11-30T01:56:27.287808Z"}],"limit":5,"offset":0}

```

## GET by id is cached in Valkey  [PASS]

```
exists claim:b2dfa234-8fe8-4f97-9311-1dd506f1e6f7 -> 1
```

## outbox drained (0 unsent)  [PASS]

```
unsent=0
```

## poison claim: retried then parked in DLQ, stays PENDING  [PASS]

```
{"reason":"max_attempts: transient evaluation failure: simulated downstream failure","original_topic":"claims.submitted","original_key":"aa05c8b8-dcf3-4d0d-b890-b1e8e8d87c81","value":{"event":"claims.submitted","version":1,"claim_id":"aa05c8b8-dcf3-4d0d-b890-b1e8e8d87c81","occurred_at":"2026-11-30T01:56:31.789889019Z"},"failed_at":"2026-11-30T01:56:34.315377872Z"}
Processed a total of 1 messages
status=PENDING
```

## Kafka down: API still accepts (201), event waits in outbox  [PASS]

```
code=201 unsent=1
```

## Kafka back: relay sends, claim gets APPROVED, nothing lost  [PASS]

```
status ok=True unsent=0
```

## worker and api exit 0 on SIGTERM  [PASS]

```
worker=0 api=0
```

## worker log sample (info only, for the record)  [PASS]

```
worker-1  | {"time":"2026-11-30T01:56:22.215703961Z","level":"INFO","msg":"worker started","group":"claims-worker","topic":"claims.submitted"}
worker-1  | {"time":"2026-11-30T01:56:32.812763318Z","level":"WARN","msg":"process failed","claim_id":"aa05c8b8-dcf3-4d0d-b890-b1e8e8d87c81","attempt":1,"err":"transient evaluation failure: simulated downstream failure"}
worker-1  | {"time":"2026-11-30T01:56:33.314062194Z","level":"WARN","msg":"process failed","claim_id":"aa05c8b8-dcf3-4d0d-b890-b1e8e8d87c81","attempt":2,"err":"transient evaluation failure: simulated downstream failure"}
worker-1  | {"time":"2026-11-30T01:56:34.315314151Z","level":"WARN","msg":"process failed","claim_id":"aa05c8b8-dcf3-4d0d-b890-b1e8e8d87c81","attempt":3,"err":"transient evaluation failure: simulated downstream failure"}
worker-1  | {"time":"2026-11-30T01:56:35.32361628Z","level":"ERROR","msg":"message sent to dlq","key":"aa05c8b8-dcf3-4d0d-b890-b1e8e8d87c81","reason":"max_attempts: transient evaluation failure: simulated downstream failure"}
worker-1  | {"time":"2026-11-30T01:56:41.847187908Z","level":"INFO","msg":"worker stopped"}
worker-1  | {"time":"2026-11-30T01:56:42.43908192Z","level":"INFO","msg":"worker started","group":"claims-worker","topic":"claims.submitted"}
worker-1  | {"time":"2026-11-30T01:57:17.167434865Z","level":"INFO","msg":"worker stopped"}
```


