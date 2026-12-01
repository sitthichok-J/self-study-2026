# ทำให้ตัวตรวจ (check-workflows.mjs) พัง 10 แบบ — จับได้ 10/10

แก้เงื่อนไขในโค้ดตัวตรวจทีละจุด (sed) แล้วรัน `npm test` ดูว่าล้ม ผล: ล้มทุกแบบ

| # | แก้อะไร | เทสต์ที่ล้ม |
|---|---|---|
| 1 | เลิกเช็ก paths มีไฟล์ตัวเอง | 3 |
| 2 | ให้ regex pin action ผ่านทุกอย่าง | 1 |
| 3 | เลิกเช็ก timeout-minutes | 2 |
| 4 | เลิกเช็กว่า working-directory มีจริง | 1 |
| 5 | เลิกเช็กว่า npm script มีใน package.json | 1 |
| 6 | เลิกเช็กลำดับติดตั้ง playwright | 1 |
| 7 | เลิกเช็ก permissions | 1 |
| 8 | เลิกจับ npm install | 1 |
| 9 | เลิกเช็ก cache-dependency-path | 1 |
| 10 | เลิกเช็ก upload path | 1 |

ข้อจำกัด: ตัวตรวจ static ไม่รู้ว่า workflow จะรันผ่านบน runner จริงไหม (เวอร์ชัน action, เครือข่าย, ลง chromium) ผลจริงดูที่หน้า Actions
