# รอบแรกของ run-all (ก่อนแก้บั๊ก endpoint)

ไฟล์ `run-results.md` ของรอบนี้ถูกเขียนทับตอนรันรอบที่ 2 ที่นี่เป็นสรุปที่จดจากผลที่อ่านไว้ ไม่ใช่ log ต้นฉบับ

ผล: 54 ผ่าน 7 ล้ม (รอบที่ 2 หลังแก้ ผ่าน 61/61)

| ข้อที่ล้ม | สาเหตุ |
|---|---|
| เทสต์ static (python) | parser ใน `tests/test_infra.py` หา `http_requests_in_flight` ไม่เจอ เพราะ metric นี้เปลี่ยนจาก `NewGaugeFunc(...)` เป็น `newGauge(...)` แก้ regex ให้รู้จักทั้งสองแบบ |
| OTel exporter ส่ง trace ได้ (`trace_export_total{result=ok} >= 1`) | อ่านได้ `ok=0 error=10` |
| Jaeger มี trace ของ claims-api | `traces=0` |
| trace ข้าม api -> worker | ไม่พบ |
| span ครบ repo.Create / outbox publish / consume | ไม่พบ |
| span kind ครบ server / producer / consumer | ไม่พบ |
| trace_id ใน log เปิดหาใน Jaeger ได้ | ไม่พบ |

ข้ออื่นทั้งหมดผ่าน รวม metric จาก SDK, alert 7 ข้อ, dashboard, log, security

สาเหตุจริงของ 6 ข้อหลังคือบั๊กเดียว: `otlptracehttp.WithEndpointURL("http://jaeger:4318")` ส่ง POST ไปที่ `/` ตรง ๆ ไม่เติม `/v1/traces` ให้ Jaeger ตอบ 404 ทุกครั้ง
เทสต์ในหน่วยรอบแรกไม่เห็น ทั้งที่ log ของ `go test` มีข้อความ `Post "http://127.0.0.1:1/"` โผล่อยู่แล้ว (ตอนนั้นไม่ได้อ่านใกล้พอ)
ข้อมูลที่ช่วยให้เจอเร็ว: counter `trace_export_total{result="error"}` ที่เพิ่มขึ้น ถ้าไม่มี metric นี้ จะเห็นแค่ Jaeger ว่างโดยไม่รู้ว่าฝั่งไหนพัง
