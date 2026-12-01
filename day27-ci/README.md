# Day 27 — CI บน GitHub Actions จริง (รันแล้ว 1/12/2026)

**สรุปตรง ๆ: push แล้ว day25, day26, day27 เขียวตั้งแต่รันแรก** ทดลองทำเทสแดงแล้ว day26 แดงจริง และกลับเขียวหลัง revert ผลจริงจดที่หัวข้อ "ผลบน Actions" ด้านล่าง ส่วน "เตรียมอะไรไว้" เป็นแผนที่เขียนไว้ก่อนรัน

## เตรียมอะไรไว้
- **จำลอง CI ด้วย checkout สดจาก GitHub** (clone commit `b3994d0` ลงโฟลเดอร์ใหม่ แล้วรันคำสั่งตาม workflow ทีละ step ใน VM): day20 unit 66 ข้อ + build ผ่าน, day25 unit 137 ข้อ + `ci:e2e` 19 ข้อผ่าน, day26 unit 139 + e2e mock 19 + contract-check 20/20 + e2e-real 8/8 (กับตัวจำลอง real-like) ผ่าน ข้อที่จำลองไม่ได้: `npx playwright install --with-deps chromium` (ใน VM ลงไม่ได้ ใช้ chromium ที่มีอยู่แล้วแทน), runner จริงของ GitHub, การ cache npm, สิทธิ์และเครือข่ายของ runner
- **`check-workflows.mjs`** ตรวจ workflow แบบ static: yaml อ่านได้, `paths` มีตัวเอง (แก้ workflow แล้ว trigger ตัวเอง) และโฟลเดอร์ของวัน, มี `workflow_dispatch`, `permissions: contents: read`, `timeout-minutes`, working-directory และ cache-dependency-path มีจริงใน repo, `npm run X` มี script ใน package.json, รัน playwright หลังติดตั้ง chromium, action pin เป็น `@vN`, ไม่ใช้ `npm install` แทน `npm ci`, upload path อยู่ในโฟลเดอร์ของ workflow
- **เทสต์ 17 ข้อ** (`npm test`): workflow ปกติผ่าน, yaml พัง, ทำให้พัง 12 แบบต้องจับได้ตามรหัสที่คาด, baseline snapshot ผลตรวจ workflow จริงทุกไฟล์ใน repo (`test/__snapshots__/baseline.json`), และเช็กว่าสำเนาใน `day*/ci/` เหมือนไฟล์ใน `.github/workflows/`
- **ทำให้ตัวตรวจพัง 10 แบบ จับได้ 10/10** (แก้เงื่อนไขในโค้ดตัวตรวจทีละจุดแล้วดูว่าเทสต์ล้ม) รอบนี้จับได้ครบรอบแรก
- **`ci/day27.yml`**: workflow ที่รัน `npm ci` + `npm test` ของโฟลเดอร์นี้ (ตรวจ workflow ของตัวเองด้วย) trigger เมื่อแก้ `day27-ci/**`, `day*/ci/*.yml` หรือไฟล์ตัวเอง
- **`red-test.patch`**: แก้ 1 บรรทัดใน spec ของ Day 26 ให้ล้ม ลองกับ checkout สดแล้ว ล้ม 1 จาก 139 ข้อ ใช้ทดลองให้ CI แดงบน branch แยก

## ที่เจอระหว่างเตรียม
- **gofmt FAIL ใน Day 8 เมื่อวาน น่าจะเป็นเพราะ CRLF ไม่ใช่โค้ดผิด**: ไฟล์ Go ในเครื่องคุณเป็น CRLF (`git ls-files --eol` บอก index เป็น `lf` แต่ working tree เป็น `crlf`) ส่วน Actions เช็กเอาต์บน Linux จะเป็น LF จึงน่าจะผ่าน ยืนยันได้ตอน workflow ของ day13 (มี `gofmt -l`) รันบน Actions ยังไม่ได้เปลี่ยน config ของ git เพราะ `.gitattributes` ทั้ง repo กระทบทุกไฟล์ ถ้าอยากแก้ถาวร เป็นเรื่องที่ต้องตัดสินใจ
- **day25.yml และ day26.yml ยังไม่อยู่ใน `.github/workflows/`** (มีแค่ day13, day14, day15, day20, github-actions) ต้องวางก่อน GitHub จะอ่าน
- **ตัวตรวจ baseline แจ้งสิ่งที่ค้างของ workflow เดิม**: day13/14/15 ไม่มี `workflow_dispatch`, `github-actions.yml` (Day 9) ไม่มี timeout และ paths ไม่ครอบตัวเอง จดไว้ใน baseline ว่าเป็นที่ค้าง ยังไม่ได้แก้เพราะไม่ใช่งานวันนี้ และเคยรันมาแล้ว
- **ยังไม่รู้สถานะจริงของ workflow เดิมบน Actions**: ผมลองอ่านหน้า Actions ของ repo จากฝั่งผม ได้แค่ day09 กับ day13 #1 ไม่มีวันที่และสถานะ (ข้อมูลน่าจะเก่าหรือไม่ครบ) และ Chrome ของคุณเชื่อมไม่ได้ตอนนั้น จึงยืนยันไม่ได้ว่า day13/14/15/20 เขียวหรือแดง ให้ดูเองที่หน้า Actions

## ขั้นตอนวัน Day 27 (ทำหลังคุณสั่ง "เอา code ขึ้น git")
1. วางไฟล์: คัดลอก `day25-angular/ci/day25.yml`, `day26-angular/ci/day26.yml`, `day27-ci/ci/day27.yml` ไปที่ `.github/workflows/` (ผมเขียนผ่าน device_bash ได้ ไม่ต้องผ่าน commit_files)
2. ที่ `day27-ci`: `npm ci` แล้ว `npm test` (ต้องผ่าน 17 ข้อ) และ `node check-workflows.mjs ..` (ดูผลทุกไฟล์)
3. commit + push ผ่าน Fork ไฟล์ workflow ใหม่ trigger ตัวเองตาม `paths`
4. ดูหน้า Actions อ่าน log ทุก step ที่แดง แก้ทีละจุดจนเขียว สิ่งที่คาดว่าอาจพัง: ลง chromium (`--with-deps`), เวลา runner, พอร์ต 8090/4310/8091, cache npm
5. ทดลองให้แดง: (แผนเดิมคือใช้ branch แต่ day26 รันเฉพาะ push เข้า main หรือ pull request จึงเปลี่ยนเป็น push แพตช์เข้า main แล้ว revert ดูหัวข้อผลบน Actions)
6. จดผลที่ `[จดหลังดูหน้า Actions]` พร้อมเวลารัน และสิ่งที่แก้

## ผลบน Actions

อ่านจากหน้า Actions ของ repo (1/12/2026) ผมเปิดดูได้โดยไม่ได้ sign in จึง **อ่าน log ของแต่ละ step ไม่ได้** เห็นแค่สถานะ ระยะเวลา และ annotation ของ run

| run | commit | ผล | เวลา |
|---|---|---|---|
| day25 #1 | 08a317a | เขียว | 1m 9s |
| day26 #1 | 08a317a | เขียว | 1m 40s |
| day27 #1 | 08a317a | เขียว | 23s |
| day26 #2 | 7ebd100 (แพตช์แดง) | **แดง** | 22s |
| day26 #3 | c761e22 (revert) | เขียว | 1m 25s |

- **รันแรกผ่านหมดโดยไม่ต้องแก้ workflow** ที่คาดว่าอาจพัง (path filter, cache npm, ลง chromium, พอร์ต) ไม่พังสักอย่างตามที่เห็นจากสถานะ
- **ทดลองแดง:** แก้ expectation ใน `claim-detail.spec.ts` บรรทัดเดียว (ตาม `red-test.patch`) day26 แดงใน 22 วินาที annotation ของ run ชี้ไปที่ไฟล์นั้น บรรทัด 67 พร้อมข้อความ `expected 'โหลดเคลมไม่สำเร็จ: รหัสเคลมไม่ถูกต้อง' to contain 'รหัสเคลมไม่ถูกต้อง (ทดลองให้แดง)'` แล้ว revert กลับเขียว
- **ทำบน main ไม่ใช่ branch:** day26 รันเฉพาะ push เข้า main หรือ pull request ผมจึง push แพตช์แดงเข้า main แล้ว revert ทันที (ถามคุณก่อนแล้ว) ประวัติ main เลยมี commit เพิ่ม 2 อัน และ main แดงอยู่ช่วงสั้น ๆ
- **warning ที่เจอและยังไม่แก้:** Node.js 20 deprecated (actions/checkout@v4, setup-node@v4, upload-artifact@v4 ถูกบังคับรันบน Node 24) และตอนแดงมี `No files were found ... claim-list-ng/test-results` เพราะเทสล้มก่อนถึง Playwright จึงไม่มีไฟล์ให้ upload
- **day09 แดงอยู่เดิม:** workflow เก่า (`github-actions.yml`, ชื่อ day09) แดงที่ push ของ Day 26 (b3994d0, run #11, 3m 20s) และแดงในทุกรันที่เห็นในหน้า Actions (#3 ถึง #11) ไม่ได้รันกับ push ของ Day 27 เพราะ paths ไม่ครอบ ยังไม่รู้สาเหตุเพราะอ่าน log ไม่ได้ ตัวตรวจของวันนี้ก็เคยชี้ว่า workflow นี้มีปัญหาอยู่ (ไม่มี timeout และ paths ไม่ครอบตัวเอง)
- **day26 ใน CI ไม่ได้ต่อ backend Go จริง:** ไม่มี Docker stack ใน runner เทส contract และ e2e-real รันกับ real-like เท่านั้น ผลกับ backend จริง (20/20, 8/8) ยังเป็นผลที่รันบนเครื่องวันที่ 30/11
- **gofmt ใน Day 8 (CRLF):** ยังไม่ได้ยืนยัน เพราะ workflow day13 ไม่ได้รันใหม่ในวันนี้

ภาพหน้า Actions อยู่ที่ `notes/actions/` (รันแรกเขียว, day26 แดง, day26 กลับเขียว) และในสไลด์ของวันนี้

## วิธีรัน
```
cd day27-ci
npm ci
npm test                     # 17 ข้อ
npm run check                # ตรวจ workflow ทุกไฟล์ใน repo (day*/ci และ ..)
npm run test:update          # อัปเดต baseline หลังตั้งใจเปลี่ยนผลตรวจ ดู diff ก่อน commit
```
