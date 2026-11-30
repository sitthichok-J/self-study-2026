# Day 26 — Angular วันที่ 11 (รอบสอง): เตรียมต่อกับ backend จริงของ Day 8

โค้ดอยู่ใน `claim-list-ng/` (ต่อจาก Day 25) โน้ตอยู่ใน `notes/day11.md` ตัวตรวจ API อยู่ใน `mock-api/`

**อัปเดต 30/11/2026: ต่อกับ backend Go จริงของ Day 8 แล้ว** (Docker Desktop บนเครื่อง Windows ของคุณ, `localhost:8080`) ผล: contract-check 20/20 ตรงที่คาด, e2e-real 8/8 ผ่าน (42.5 วินาที), Day 8 `run-all.ps1` ผ่านทุกข้อยกเว้น gofmt (ดูหัวข้อ "ผลกับ backend จริง") ที่ผมเดาจากโค้ด Go ไม่ผิดสักข้อ แต่ข้างล่างยังเก็บส่วนที่ซ้อมกับ `real-like` ไว้ (เขียนก่อนได้รันของจริง) และบอกชัดว่าส่วนไหนเป็นผลของจริง ส่วนไหนเป็นผลซ้อม

## สิ่งที่ mock ต่างจาก backend จริง (อ่านจากโค้ด Go ไม่ใช่จากการรัน)
| เรื่อง | mock เดิม (Day 19–25) | backend จริงตามโค้ด |
|---|---|---|
| id | `CLM-001` | uuid v4 (`domain.NewUUID`) |
| `GET /claims/{id}` ที่ id ไม่ใช่ uuid | 404 | **400** `invalid input: id is not a uuid` (`service.Get` เช็ค `IsUUID` ก่อน) |
| สถานะหลังสร้าง | PENDING ตลอด | PENDING แล้ว worker (Kafka) เปลี่ยนเป็น APPROVED (`ok`) หรือ REJECTED (`over_limit`, ยอด > 5,000,000 สตางค์) `FAKE-POISON` ค้าง PENDING (ไป DLQ) |
| `decision_reason` | `amount_over_limit` เฉพาะ REJECTED | `over_limit` หรือ `ok` |
| ลิสต์ | สดทันที | **แคช 10 วินาที** (`ListTTL`) ไม่ถูกล้างตอนสร้างหรือเปลี่ยนสถานะ เคลมใหม่จึงอาจขึ้นช้าถึง 10 วินาที |
| `limit=abc`, `status=BOGUS` | 200 | 400 |
| Idempotency-Key ยาวเกิน 100 ตัวอักษร | รับ | 400 |

## สถานะ (วัดจริงบน Linux ในแชท)
- **แก้แอป 1 จุด**: หน้า detail เดิมแสดง `backend ตอบ HTTP 400` ดิบ ๆ เมื่อ id ผิดรูปแบบ (เพราะ mock ไม่เคยตอบ 400) ตอนนี้แสดง "รหัสเคลมไม่ถูกต้อง" เพิ่มเทสต์ 2 ข้อ (400 และ baseline ตารางข้อความ error ตามรหัส HTTP) unit test เป็น **139/139** (Day 25 คือ 137) e2e ชุดเดิมกับ mock ยังผ่าน **19/19**
- **`mock-api/real-like.mjs`**: API จำลองที่ทำตามตารางด้านบน ใช้ซ้อมที่ที่รัน Docker ไม่ได้ **ไม่ใช่ backend จริง** และไม่พิสูจน์ว่า backend จริงทำแบบนั้น มันเป็น "ความเข้าใจของผมจากการอ่านโค้ด" ถ้าอ่านผิด ผลซ้อมก็ผิดตาม
- **`mock-api/contract-check.mjs`**: ตรวจสัญญา API 20 ข้อ ยิงได้กับทุกตัว (`--target=real` ต้องผ่านหมด, `--target=mock` ข้อที่ต่างต้อง "ต่างตามที่จดไว้") ผล: mock เดิม 20/20 ตรงที่คาด (6 ข้อต่างจากของจริงตามที่จด), real-like 20/20 ผ่าน
- ทำให้ real-like พัง 8 แบบ จับได้ 8/8 รอบแรกจับได้ 7 หลุด 1 (ลิสต์เรียงเก่าสุดก่อน) เพราะตอนนั้นตัวตรวจสร้างเคลมแค่ใบเดียว ลำดับจึงไม่มีความหมาย แก้ให้สร้าง 2 ใบเว้นห่างกัน
- **e2e ชุดใหม่ `e2e-real/` (8 ข้อ)** ชี้ backend ที่รันอยู่ ไม่เปิด mock เอง ไม่มี `/__reset` ใช้ patient_ref ไม่ซ้ำและตรวจแบบสัมพัทธ์ ซ้อมกับ real-like (worker 1.5 วินาที, แคชลิสต์ 10 วินาที) ผ่าน 8/8 ใน ~46 วินาที รอบแรกล้ม 2 ข้อด้วยความผิดของเทสต์เอง: (1) ตรวจ HTML ทันทีหลังสร้าง ทั้งที่แคชลิสต์ยังไม่หมดอายุ (2) ใช้ `locator.first().textContent()` ตอนลิสต์ว่าง มันรอจนหมดเวลาทั้งเทสต์ แก้เป็นรอแบบ poll และใช้ `allTextContents()`
- ทำให้แอปพัง 5 แบบ ชุด e2e-real จับได้ **4/5**: detail ไม่แยก 400, ไม่แสดงเหตุผล, proxy ไม่ส่ง idempotency-key (ล้ม 6 ข้อ), ไม่ส่ง status ไป backend จับได้ ส่วน **interceptor ไม่เติม Idempotency-Key หลุด** เพราะฟอร์มทั้งสองแบบสร้าง key เองอยู่แล้ว interceptor เป็นแค่ตัวสำรอง ชุดนี้จึงมองไม่เห็น (unit test ของ Day 21 ครอบอยู่) ไม่ได้ปิดช่องนี้
- ภาพหน้าจอ: `notes/screenshots/` ภาพ 1–7 ผลรันเทสต์ ภาพ 8–17 หน้าแอปจริง (production build SSR) ที่รันกับ real-like: ลิสต์ id เป็น uuid, detail ตอน PENDING → APPROVED, REJECTED + `over_limit`, FAKE-POISON ค้าง PENDING, id ผิดรูปแบบ (400), uuid ที่ไม่มี (404), กรอง PENDING, และหลังส่งฟอร์มที่ลิสต์ยังไม่มีเคลมใหม่ (ภาพ 16) จนแคชหมดอายุเคลมใหม่จึงขึ้นใบแรก (ภาพ 17) สคริปต์ `notes/app-screenshots.mjs`

## สิ่งที่เจอและยังไม่ได้แก้
- หลังกดส่งฟอร์มแล้วกลับหน้ารายการ **เคลมที่เพิ่งสร้างอาจยังไม่ขึ้นนานถึง 10 วินาที** ซึ่งเป็นไปตามที่ backend จริงแคชลิสต์ (ภาพ 16 → 17 ของตัวซ้อม และ `real-run/shots/s9 → s10` ของจริง) ผู้ใช้จะนึกว่าส่งไม่สำเร็จแล้วกดซ้ำ (Idempotency-Key เดิมกันการสร้างซ้ำได้ แต่ไม่ช่วยเรื่องความรู้สึก) ทางแก้ที่เป็นไปได้: แสดงเคลมที่เพิ่งสร้างไว้ในลิสต์เองฝั่งแอป หรือข้อความ "ส่งแล้ว รายการอาจใช้เวลาอัปเดตสักครู่" หรือให้ backend ล้างแคชลิสต์ตอนสร้าง ยังไม่ได้เลือก/ทำ (ยืนยันแล้วว่าของจริงเป็นแบบนี้ รอคุณเลือกทาง)
- สถานะในลิสต์ก็ล้าหลังได้เช่นกัน (PENDING ค้างในลิสต์ทั้งที่ detail เป็น APPROVED แล้ว) ด้วยเหตุผลเดียวกัน

## แก้ข้อความเดิมของ Day 25 ที่ผมเขียนเกินจริง
ใน `day25-angular/notes/day10.md` มีประโยค "บั๊กที่เจอจากภาพหน้าจอหรือการรันจริง ไม่ใช่จากเทสต์ ... mock ต่อเคลมใหม่ผิดที่" ซึ่งผิด: บั๊กของ mock ตัวนั้นเจอจากเทสต์ e2e "สร้างเคลมแล้วอยู่ใบแรก" ไม่ใช่จากภาพ (README ของ Day 25 เขียนถูก) แก้ประโยคนั้นในไฟล์ Day 25 แล้วในงานวันนี้

## ผลกับ backend จริง (รันแล้ว 30/11/2026)
- **Day 8 `run-all.ps1`** (ผมเปิดผ่านไฟล์ `scripts\run-all-keep.bat` ที่เพิ่มใหม่ คือ run-all.bat + `-Keep`): ผ่านทุกข้อ ยกเว้น `gofmt clean` FAIL เดาว่าเป็น line ending แบบ CRLF ของ Windows แต่ยังไม่ได้ตรวจ ภาพ `notes/real-run/img-2-day08-summary.png`
- **contract-check กับของจริง: 20/20 ตรงที่คาด** ภาพ `img-1-contract-real-20of20.png` ผลเต็ม `notes/contract-results-real.md` log `notes/real-run/1-contract.txt` รอบแรกได้ 0/20 เพราะ api กับ worker ของ Day 8 หยุดไปหลังเทส SIGTERM ของสคริปต์ (ไม่ใช่ความผิดของ API) เก็บ log รอบนั้นไว้ที่ `1-contract-FIRST-backend-was-stopped.txt` แล้วเปิด container กลับและรันซ้ำ
- **e2e-real กับของจริง: 8/8 ผ่าน** ภาพ `img-3-e2e-real-8-of-8.png` log `5-e2e-real.txt` รันกับ production build SSR ที่ชี้ `BACKEND_URL=http://localhost:8080`
- **ภาพหน้าจอจริง 10 ภาพ** อยู่ `notes/real-run/shots/` (s1–s10) ถ่ายด้วย `notes/app-screenshots.mjs` ตัวเดิมกับ backend จริง ภาพ s9 → s10 ยืนยันว่า **ลิสต์ล้าหลังหลังส่งฟอร์มเป็นของจริง**: หลังกดส่ง ลิสต์ยังไม่มีเคลมใหม่ (s9) พอแคชหมดอายุเคลมใหม่จึงขึ้นใบแรก (s10) ข้อนี้เลยย้ายจาก "สงสัย" เป็น "เจอจริง" ยังไม่ได้แก้
- **build บน Windows ไม่ผ่าน (ปัญหาของเครื่อง ไม่ใช่โค้ด)**: `npm run build` ล้ม เพราะ esbuild ไปเจอไฟล์ Yarn PnP ในโฟลเดอร์ home (`C:\Users\ASUS\.pnp.cjs` ตามพาธใน error) แล้วไม่ยอม import `@angular/core` log `notes/real-run/4-build.txt` วิธีที่ผมทำ: build ใน cloud แล้วแตก `dist` ลงเครื่องคุณ (`claim-list-ng/dist-from-vm.zip` แตกเป็น `dist/` ซึ่งอยู่ใน .gitignore อยู่แล้ว) e2e ที่ผ่านจึงรันบน build จากที่อื่น ไม่ใช่ build ในเครื่อง ถ้าจะ build เองบน Windows ต้องย้ายหรือเปลี่ยนชื่อไฟล์ `.pnp.cjs` ใน home (ผมไม่ได้แตะ) หรือเลิกใช้ Yarn ตรงนั้น
- ไฟล์ช่วยรัน (ดับเบิลคลิก): `run-real-checks.bat` (ครบชุด), `run-real-contract.bat`, `run-real-e2e.bat`, `run-real-shots.bat` ทุกตัวเขียน log ไว้ที่ `notes/real-run/`
- เทสต์เหล่านี้สร้างเคลมปลอม (`FAKE-`) ลงฐานข้อมูลของ stack ซ้อมของ Day 8 ตอนนี้ stack นั้นยังรันค้างอยู่ (stack Day 13 หยุดอยู่ ตามที่คุณหยุดเอง)

## ยังไม่ได้ทำ
- ยังไม่ได้รันบน GitHub Actions (`ci/day26.yml` วางที่ `.github/workflows/` เอง ในนั้นรันกับ real-like เท่านั้น ไม่มี backend จริงใน CI)
- ยังไม่ได้แก้ลิสต์ล้าหลังหลังส่งฟอร์ม (ตัวเลือกอยู่หัวข้อด้านบน)
- ไม่ได้ตรวจว่า gofmt FAIL เพราะ CRLF จริงไหม

## วิธีรัน (ซ้อมกับ real-like)
```
cd mock-api && PORT=8091 node real-like.mjs                         # ตัวหนึ่ง (ปรับ WORKER_DELAY_MS, LIST_TTL_MS ได้)
node mock-api/contract-check.mjs http://localhost:8091 --target=real
node mock-api/contract-mutations.mjs                                 # ทำให้ real-like พัง 8 แบบ
cd claim-list-ng && npm ci && npm run build
BACKEND_URL=http://localhost:8091 npm run e2e:real
(กลับไปที่ day26-angular) node notes/e2e-real-mutations.mjs                  # ทำให้แอปพัง 5 แบบ แล้วดูว่า e2e-real จับได้ไหม
npm run test:ci                                                      # unit 139 ข้อ
```
ข้อมูลทั้งหมดเป็นข้อมูลปลอม (`FAKE-`)
