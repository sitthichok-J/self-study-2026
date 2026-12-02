# Day 29 — Security basics (backend Go + Angular SSR)

ต่อจาก Day 28 (`day28-observability-sdk`) ข้อมูลทั้งหมดเป็นข้อมูลสมมติ โฟลเดอร์นี้มี 3 ส่วน: `backend/` (Go, เอามาจาก Day 28 แล้วเพิ่ม rate limit), `web/` (Angular SSR จาก Day 26 แล้วเพิ่ม security header และคุม proxy `/api`), `mock-api/` (ใช้กับ e2e ฝั่ง web)

## ต้องอ่านก่อน: สถานะการตรวจ

| ส่วน | ผล | ไฟล์ |
|---|---|---|
| `go test ./...` | ผ่านหมด 131 เทสต์ (รวม subtest 175), `gofmt -l` ว่าง, `go vet` สะอาด รันใน Docker `golang:1.26` (Go 1.26.11) | `backend/notes/t-*.txt` |
| เทสต์ static (python) | 41 ข้อ ผ่าน (เพิ่มจาก Day 28: rate limit ต่อเข้า compose/main, ห้ามถอย dependency ที่แก้แล้ว) | `backend/notes/t-5-static.txt` |
| mutation backend | จับได้ 23 จาก 23 (รอบแรก 22/23, ดูหัวข้อบั๊กที่เจอ) | `backend/notes/mutations.txt` |
| `run-all.ps1` กับ stack จริง | ผ่าน 68/68 (Day 28 มี 61 เพิ่มขั้น rate limit 7 ขั้น) | `backend/notes/run-results.md` |
| govulncheck | รอบแรกเจอ 2 รายการ แก้แล้วสแกนซ้ำ **ไม่พบ** ทั้ง source และ binary | `backend/notes/vuln-1-govulncheck.txt` (รอบแรกเก็บไว้ใน `fix-*.txt` และด้านล่าง) |
| gitleaks | 2 จุดที่รู้อยู่แล้ว ตัดสินใจไม่แก้ (ดูด้านล่าง) | `backend/notes/vuln-2-gitleaks.txt` |
| `npm audit` (web) | 0 vulnerabilities จาก 374 package ไม่มีอะไรให้แก้ | `web/notes/w-2-audit.txt` |
| `ng test` (web) | ผ่าน 197 เทสต์ใน 24 ไฟล์ (ของใหม่ 63: `security-headers.spec.ts` กับ `api-proxy.spec.ts` + snapshot) | `web/notes/w-3-ng-test.txt`, `vitest-unit-vm.txt` |
| mutation web | จับได้ 22 จาก 22 | `web/notes/mutations-web.txt` |
| e2e web (Playwright กับ SSR build + mock) | ผ่าน 27/27 (ของใหม่ 8 ข้อใน `security.e2e.ts`) | `web/notes/w-6-e2e.txt` |
| รันบน cloud | ไม่ได้ (ดึง Go module ไม่ได้) Go/govulncheck/gitleaks/Playwright รันบน Windows ผ่านสคริปต์ .bat ส่วน `ng build` ทำใน VM เพราะ Windows ล้มด้วยไฟล์ `.pnp.cjs` ใน home (ปัญหาเดิมของ Day 26) แล้วเอา `dist/` มาวาง | |

## ผลสรุป แยกเป็น 3 กอง

### แก้แล้ว (ทุกข้อมีเทสต์ และเคยทำให้พังแล้วเทสต์ล้ม)

- **ช่องโหว่ใน dependency (govulncheck):** GO-2026-6865 `klauspost/compress` v1.20.1 panic ตอนเจอ frame สองบล็อก (ถึงโค้ดเราผ่าน `expfmt` ของ Prometheus) ขึ้นเป็น v1.20.2; GO-2026-6859 `net/http` ของ Go 1.26.10 server crash จาก race ของ `MaxBytesReader` ขึ้นเป็น Go 1.26.11 (ดึง image `golang:1.26` ใหม่) สแกนซ้ำแล้วสะอาด เทสต์: `TestPatchedDependencies` ใน `tests/test_infra.py` เช็กว่า go.mod/go.sum ไม่ถอยต่ำกว่า v1.20.2
- **Rate limit ที่ API:** token bucket ต่อไอพีของ peer (`RATE_LIMIT_RPS` 50, `RATE_LIMIT_BURST` 100, ปิดได้ด้วย rps=0) วางก่อนตรวจ token จึงกันการเดา token ด้วย ตอบ 429 + `Retry-After` + security headers, `/healthz` `/readyz` ไม่ถูกจำกัด, เก็บ bucket ไม่เกิน 10,000 รายการ, ไม่เชื่อ `X-Forwarded-For`, มี metric `rate_limited_total` และ log `security_event=rate_limited` (ไม่ log ไอพี) เทสต์ 17 ข้อ + mutation 23 จุด + ยิงจริง 400 ครั้งติดกัน (401 = 115, 429 = 285 เริ่มโดนที่ครั้งที่ 105)
- **ขนาด header ของ request:** `MaxHeaderBytes` 16 KiB ที่ API (เช็กด้วยเทสต์ static)
- **Security header ของ SSR server (Angular):** CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, ปิด `x-powered-by` เทสต์หน่วย 13 ข้อ + snapshot + e2e ยืนยันกับ server จริงว่า CSP ใหม่ไม่ทำให้หน้าพัง (hydrate ได้, กดปุ่มได้, ไม่มี violation, ไม่มี console error)
- **Proxy `/api` (Angular):** ส่งต่อเฉพาะ `/claims` และ `/claims/<id>` (allowlist), GET/POST เท่านั้น (405 + Allow), query ≤ 512 (414), POST ต้องมี content-length และ ≤ 1 MiB (411/413), timeout 10 วินาที (504 แยกจาก 502), `Cache-Control: no-store` ทุก response, ส่ง header ต่อไปเฉพาะ content-type/accept/idempotency-key (ไม่ส่ง authorization/cookie) เทสต์หน่วย 50 ข้อ + e2e
- **Secrets ใน repo/log:** เทสต์ static สแกน repo, `.env` ถูก git-ignore, run-all ตรวจว่า log ของ api/worker ไม่มี token/JWT_SECRET/patient_ref (ผ่านเหมือน Day 28)

### ยังไม่แก้

- **CSP ยังมี `'unsafe-inline'` สำหรับ script และ style** เพราะ Angular SSR ฝัง script ของ event replay เป็น inline ทางแก้คือ nonce ต่อ request (ต้องแตะ SSR engine) ตอนนี้ CSP ยังกัน object, frame, form action, base-uri และแหล่งภายนอกได้
- **Rate limit อยู่หลัง proxy:** ทุกผู้ใช้ที่มาทาง SSR proxy มาจากไอพีเดียว จึงใช้ bucket ร่วมกัน (ไม่ได้ทดสอบผ่าน proxy จริงด้วย stack รวมวันนี้) ทางแก้ที่ถูกคือจำกัดตาม `sub` ของ token หลัง auth หรือระบุ proxy ที่เชื่อถือได้ และ bucket เก็บในหน่วยความจำของแต่ละ instance (หลาย replica ก็แยกกันนับ)
- **ไม่มี TLS / HSTS** ทุกอย่างวิ่ง http ใน dev
- **หน้า UI ยังไม่มี login** proxy จึงไม่ส่ง `Authorization` ไป backend ที่ต้องมี token (เรื่องเดิมตั้งแต่ Day 10)
- **ชื่อ route ของ 429 เป็น `unmatched`** ใน `http_requests_total` เพราะ limiter อยู่ก่อน router (ดูภาพที่ 2) ไม่กระทบ alert แต่แยกไม่ได้ว่าโดน limit ที่ route ไหน
- **govulncheck/gitleaks ยังไม่อยู่ใน CI** และ Dockerfile ใช้ `golang:1.26` แบบลอย ถ้าเครื่องมี image เก่าค้างจะ build ด้วย 1.26.10 ที่มีช่องโหว่ได้ (ตอนนี้กันด้วยการรัน govulncheck ด้วยมือเท่านั้น ไม่มีเทสต์จับ)
- รายการเดิมใน `backend/SECURITY.md` (HS256 ใช้ secret ร่วม, Postgres/Valkey/Kafka เปิดแบบ dev, Day 9 Kong ไม่ตรวจ JWT ฯลฯ)
- **`ng build` บน Windows ยังล้ม** ต้องย้าย/เปลี่ยนชื่อ `C:\Users\ASUS\.pnp.cjs` (ผมไม่ได้แตะ)

### ตัดสินใจไม่แก้ (พร้อมเหตุผล)

- **gitleaks เจอ `.env`:** เป็นไฟล์ที่ run-all สุ่มสร้างบนเครื่อง และ git-ignore (มีเทสต์เช็ก) ไม่ได้ขึ้น GitHub
- **gitleaks เจอค่าใน `config_test.go`:** เป็นค่าปลอมที่เทสต์ตั้งเองเพื่อทดสอบเงื่อนไข "secret ยาวพอ" ถ้าเปลี่ยนให้ไม่ชนกฎ เทสต์จะไม่เหมือนของจริง
- **ไม่ตั้ง CORS:** browser เรียกผ่าน SSR ที่ origin เดียวกัน (`/api`) จึงไม่ต้องเปิด cross-origin
- **ไม่เชื่อ `X-Forwarded-For` ใน limiter:** client ปลอมเองได้ จะเอาไปใช้ต้องมีรายการ proxy ที่เชื่อถือก่อน (ดูกอง "ยังไม่แก้")
- **ไม่ทำ `npm audit fix`:** ไม่มีรายการให้แก้

## บั๊ก/ข้อผิดพลาดที่เจอระหว่างทำ

- **ช่องโหว่จริง 2 รายการจาก govulncheck** (ด้านบน) ตอนเขียน Day 28 ผมเขียนว่าเป็น "ตั้งใจทำใน Day 29" วันนี้รันแล้วเจอจริง ไม่ใช่ผลเดา
- **เทสต์ evict หลวม:** mutation ที่ทำให้ `evict` ไม่ลบ bucket ที่เติมเต็มรอดจากเทสต์เดิม (ทั้งที่ชื่อเทสต์บอกว่าลบ idle ก่อน) เพราะโค้ดสำรองลบ bucket สุ่มไปทีละอันจนไม่เกินเพดาน เทสต์เดิมดูแค่ว่า busy ไม่ได้ bucket ใหม่ แก้เป็นเช็กว่าเหลือ 2 bucket (busy + newcomer) แล้วจับได้ นอกจากนี้ mutation 4 ข้อรอบแรกถูกนับว่า "จับได้" ทั้งที่แค่ compile ไม่ผ่าน (import ไม่ถูกใช้) เขียนใหม่ให้ compile ได้ จึงจับด้วยเทสต์จริง
- **สคริปต์ mutation หัวไฟล์หายรอบแรก** (ผมเขียนทับผิด) ผลรอบนั้นเป็น "mut: command not found" ทั้งหมด ไม่มีค่า รันใหม่
- **เทสต์ e2e เก่าของ Day 25 อ่านการ์ดเร็วเกินไป:** `เปิดหน้าแล้วเห็น CLM-023 ถึง CLM-014` ล้มทั้งสองรอบ (ได้รายการว่างตอนอ่าน ทั้งที่ภาพตอนล้มมีการ์ดครบ) แปลว่าอ่านแข่งกับ hydration แก้ให้รอการ์ด 10 ใบก่อน **ยังไม่รู้ว่าที่เพิ่งล้มเพราะ CSP/proxy ใหม่ทำให้ช้าลงหรือเทสต์เก่าเสี่ยงอยู่แล้ว** ไม่ได้ทดลองย้อนกลับ
- **`ng build` บน Windows ล้ม** ด้วยไฟล์ Yarn PnP ใน home เหมือน Day 26 (build ใน VM แทน)

## ภาพจากการรันจริง

| รูป | ดูอะไร |
|---|---|
| `backend/notes/screenshots/1-prometheus-rate-limited-total.png` | `rate_limited_total` ของ api = 854 (สะสมจากการยิงหลายชุดในขั้น rate limit และขั้นตรวจ header) worker = 0 |
| `backend/notes/screenshots/2-prometheus-requests-by-code.png` | request ของ api แยกตามรหัส: 401 = 151, 429 = 854 ที่ route `unmatched` |

## รัน

ต้องมี Docker Desktop (backend) และ Node 22 (web) สคริปต์ดับเบิลคลิก ผลลง `notes/`

```
backend\scripts\sec-test.bat      gofmt, vet, go test, เทสต์ static
backend\scripts\mutations.bat     ทำให้พัง 23 จุด
backend\scripts\vuln-scan.bat     govulncheck (source + binary) และ gitleaks
backend\scripts\fix-deps.bat      ดึง golang:1.26 ใหม่ + ขึ้น klauspost/compress แล้ว tidy (ที่ใช้แก้วันนี้)
backend\scripts\real-run.bat      ยก stack จริง 68 ขั้น ปล่อย stack ไว้   (stack-down.bat ปิด)
web\scripts\web-all.bat           npm ci, npm audit, ng test, ng build, e2e
web\scripts\web-e2e.bat           e2e อย่างเดียว (ต้องมี dist/)
web\scripts\shots.bat             ถ่ายภาพ Prometheus (ต้องรัน real-run ค้างไว้)
node web\scripts\mutations.mjs     ทำให้พัง 22 จุดฝั่ง web (รันได้ใน VM)
```
