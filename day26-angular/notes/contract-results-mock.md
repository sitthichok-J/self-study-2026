# ผล contract-check

ยิงที่ http://localhost:8090 (target=mock) เมื่อ 2026-11-30T01:13:55.050Z

| ข้อ | ผล |
|---|---|
| GET /claims ไม่ใส่ parameter -> 200 { items[], limit:20, offset:0 } | ผ่าน |
| GET /claims?limit=5 -> items ไม่เกิน 5 และ limit=5 | ผ่าน |
| GET /claims?limit=101 -> 400 {error} | ผ่าน |
| GET /claims?limit=abc -> 400 "limit and offset must be integers" | ต่างตามที่จดไว้ |
| GET /claims?status=BOGUS -> 400 (status ไม่รู้จัก) | ต่างตามที่จดไว้ |
| POST ไม่มี Idempotency-Key -> 400 | ผ่าน |
| POST patient_ref รูปแบบผิด -> 400 | ผ่าน |
| POST amount = 0 -> 400 | ผ่าน |
| POST body มีฟิลด์เกิน -> 400 | ผ่าน |
| POST Idempotency-Key ยาวเกิน 100 ตัวอักษร -> 400 | ต่างตามที่จดไว้ |
| POST ปกติ -> 201 PENDING มี id, Location และฟิลด์ครบ (amount เป็นจำนวนเต็ม) | ผ่าน |
| POST key เดิม + body เดิม -> 200 id เดิม + Idempotent-Replayed: true | ผ่าน |
| POST key เดิม + body ต่าง -> 409 | ผ่าน |
| GET /claims/{id} ของที่เพิ่งสร้าง -> 200 id ตรงกัน | ผ่าน |
| GET /claims/{uuid ที่ไม่มีอยู่} -> 404 "claim not found" | ผ่าน |
| GET /claims/{id ที่ไม่ใช่ uuid} -> 400 (ไม่ใช่ 404) | ต่างตามที่จดไว้ |
| เคลมที่เพิ่งสร้าง 2 ใบ (เว้นห่างกัน) ขึ้นในลิสต์ภายใน WAIT_LIST_MS (ลิสต์แคช) ใบหลังอยู่ก่อนใบแรก และใบแรกยังอยู่ | ผ่าน |
| ลิสต์เรียงใหม่สุดก่อน (created_at ลดลง) | ผ่าน |
| worker เปลี่ยนเคลมยอดปกติเป็น APPROVED (reason "ok") ภายใน WAIT_MS | ต่างตามที่จดไว้ |
| worker เปลี่ยนเคลมยอดเกิน 5,000,000 สตางค์เป็น REJECTED (reason "over_limit") | ต่างตามที่จดไว้ |

ตรงตามที่คาด 20/20
